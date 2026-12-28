"""The phone: modem, SIM card, network, calls and mobile data, through ofono.

The state "modem" is what mozMobileConnections and mozIccManager say, "calls"
what mozTelephony says (rhea/compat/compat-phone.js). Neither is there on a
device that has no ofono."""
import glob, hashlib, os, re, time
import dbus
from gi.repository import GLib

OFONO, CONNMAN = 'org.ofono', 'net.connman'
FACES = ('SimManager', 'NetworkRegistration', 'ConnectionManager', 'MessageWaiting', 'RadioSettings', 'SupplementaryServices')
CALL = {'active': 'connected', 'held': 'held', 'dialing': 'dialing', 'alerting': 'alerting', 'incoming': 'incoming', 'waiting': 'incoming'}
CARD = {'none': 'ready', 'pin': 'pinRequired', 'puk': 'pukRequired', 'network': 'networkLocked', 'netsub': 'networkSubsetLocked', 'corp': 'corporateLocked', 'service': 'serviceProviderLocked'}
NET = {'registered': 'registered', 'roaming': 'registered', 'searching': 'searching', 'denied': 'denied'}
TECH = {'gsm': 'gsm', 'edge': 'edge', 'umts': 'umts', 'hsdpa': 'hsdpa', 'hsupa': 'hsupa', 'hspa': 'hspa', 'lte': 'lte', 'nr': 'lte'}
DIVERT = ('VoiceUnconditional', 'VoiceBusy', 'VoiceNoReply', 'VoiceNotReachable')
BARRING = {0: 'VoiceOutgoing', 1: 'VoiceOutgoing', 2: 'VoiceOutgoing', 3: 'VoiceIncoming', 4: 'VoiceIncoming'}
BARRED = {0: 'all', 1: 'international', 2: 'internationalnothome', 3: 'always', 4: 'whenroaming'}
DONE = {'activation': 'smServiceEnabled', 'registration': 'smServiceRegistered', 'deactivation': 'smServiceDisabled', 'erasure': 'smServiceErased'}


def why(e):
    """ofono's errors, in the words Firefox OS had for them."""
    name = e.get_dbus_name().rsplit('.', 1)[-1] if isinstance(e, dbus.DBusException) and e.get_dbus_name() else type(e).__name__
    return {'IncorrectPassword': 'IncorrectPassword', 'InvalidFormat': 'BadNumberError', 'NotImplemented': 'RequestNotSupported', 'NotSupported': 'RequestNotSupported',
            'AccessDenied': 'FDNBlockedError', 'EmergencyActive': 'InvalidStateError', 'NotAvailable': 'RadioNotAvailable', 'UnknownMethod': 'RequestNotSupported'}.get(name, 'GenericFailure') + f': {name}'


class Phone:
    def __init__(self, d):
        self.d, self.bus, self.path, self.modem, self.p, self.calls, self.ended = d, d.bus, None, {}, {}, {}, {}
        self.speaker = self.muted = False
        self.want = {'on': False, 'roaming': False, 'apn': False}  # False: Rhea has not said yet
        self.cell = {}  # connman's side of mobile data: path -> properties
        self.radio = d.setting('radio')  # what Rhea wanted last, for a modem that comes back
        self.changing = None  # 'enabling' or 'disabling'
        self.waking = None  # a card that may be in
        self.clearing, self.cleared = False, set()  # access points going back to ofono's
        self.faces = {}  # what another part does once an interface is there
        d.phone = self
        if not os.path.exists('/usr/sbin/ofonod') and not d.bus.name_has_owner(OFONO): return
        self.publish(); self.show_calls()
        d.bus.watch_name_owner(OFONO, self.came)
        on = lambda f, signal, face: d.bus.add_signal_receiver(f, signal, f'{OFONO}.{face}', OFONO, path_keyword='path')
        on(self.modem_added, 'ModemAdded', 'Manager'); on(lambda gone, path=None: gone == self.path and self.lost(), 'ModemRemoved', 'Manager')
        on(self.modem_changed, 'PropertyChanged', 'Modem')
        for face in FACES: on(lambda name, value, path=None, face=face: self.changed(face, name, value, path), 'PropertyChanged', face)
        on(self.call_added, 'CallAdded', 'VoiceCallManager'); on(self.call_removed, 'CallRemoved', 'VoiceCallManager')
        on(self.call_changed, 'PropertyChanged', 'VoiceCall'); on(self.call_ending, 'DisconnectReason', 'VoiceCall')
        on(lambda text, path=None: self.ussd(text, False), 'NotificationReceived', 'SupplementaryServices')
        on(lambda text, path=None: self.ussd(text, True), 'RequestReceived', 'SupplementaryServices')
        d.on_kernel.append(self.tray)
        d.bus.watch_name_owner(CONNMAN, self.connman_came)
        d.bus.add_signal_receiver(self.services, 'ServicesChanged', CONNMAN + '.Manager', CONNMAN)
        d.bus.add_signal_receiver(self.service_changed, 'PropertyChanged', CONNMAN + '.Service', CONNMAN, path_keyword='path')
        d.bus.add_signal_receiver(lambda path, p: self.switch(False) if self.clearing else self.data(), 'TechnologyAdded', CONNMAN + '.Manager', CONNMAN)

    # ---- ofono ------------------------------------------------------------------

    def ask(self, face, method, *what, done=None, failed=None, path=None, timeout=30):
        o = self.bus.get_object(OFONO, path or self.path or '/', introspect=False)
        getattr(dbus.Interface(o, f'{OFONO}.{face}'), method)(
            *what, timeout=timeout, reply_handler=lambda *a: done and done(*[self.d.plain(x) for x in a]),
            error_handler=lambda e: failed(why(e)) if failed else self.d.log(f'ofono {method}:', e.get_dbus_name()))

    def put(self, face, name, value, done=None, failed=None, path=None):
        value = dbus.Boolean(value, variant_level=1) if isinstance(value, bool) else dbus.UInt16(value, variant_level=1) if isinstance(value, int) else dbus.String(value, variant_level=1)
        self.ask(face, 'SetProperty', name, value, done=done and (lambda *_: done()), failed=failed, path=path, timeout=60)

    def came(self, owner):
        self.lost()
        if owner: self.ask('Manager', 'GetModems', path='/', done=lambda all: [self.modem_added(path, p) for path, p in all])

    def lost(self):
        self.path, self.modem, self.p, self.changing = None, {}, {}, None
        for path in list(self.calls): self.call_removed(path)
        self.publish()

    def modem_added(self, new, p, path=None):
        if self.path: return
        self.path, self.modem = str(new), self.d.plain(p)
        if not self.modem.get('Powered'): self.put('Modem', 'Powered', True)
        if self.radio is not None and self.radio != self.modem.get('Online'): self.put('Modem', 'Online', self.radio)
        self.look(self.modem.get('Interfaces', [])); self.publish()

    def modem_changed(self, name, value, path=None):
        if path != self.path: return
        self.modem[str(name)] = value = self.d.plain(value)
        if name == 'Online': self.changing = None
        if name == 'Interfaces': self.look(value)
        self.publish()

    def look(self, faces):
        """What the modem can do depends on the card and the radio."""
        have = {f.rsplit('.', 1)[-1] for f in faces if f.startswith(OFONO + '.')}
        for face in [f for f in self.p if f not in have]: del self.p[face]
        for face in have:
            if face in self.p: continue
            self.p[face] = {}
            if face in FACES: self.ask(face, 'GetProperties', done=lambda p, face=face: self.known(face, p), failed=lambda e: None)
            if face == 'VoiceCallManager': self.ask(face, 'GetCalls', done=lambda all: [self.call_added(path, p) for path, p in all])
            if face in self.faces: self.faces[face]()

    def known(self, face, p):
        if face not in self.p: return
        self.p[face].update(p); self.publish()
        if face == 'ConnectionManager': self.data()

    def changed(self, face, name, value, path):
        if path != self.path or face not in self.p: return
        self.p[face][str(name)] = self.d.plain(value); self.publish()

    # ---- A card that is put in while the phone runs ------------------------------

    def tray(self, said):
        """The modem sees a card go, but not one that comes (Xperia XA2): the kernel tells of the tray."""
        if b'SUBSYSTEM=extcon' in said and b'sim_detect' in said and not self.waking: self.waking = GLib.timeout_add_seconds(4, self.wake_card)

    def wake_card(self):
        self.waking = None
        closed = any('MECHANICAL=1' in self.d.read(f[:-4] + 'state') for f in glob.glob('/sys/class/extcon/*/name') if 'sim_detect' in self.d.read(f))
        if closed and self.path and not self.p.get('SimManager', {}).get('Present'):
            self.d.log('a card may be in: the modem looks for it')
            self.card_power(0); GLib.timeout_add_seconds(2, self.card_power, 1)

    def card_power(self, on):
        """ofono has no word for this. IRadio 1.1, setSimCardPower_1_1(serial, state); ofono hears the answer and what follows."""
        import gbinder
        face, slot = 'android.hardware.radio@1.1::IRadio', int(re.sub(r'\D', '', self.path or '') or 0) + 1
        self.names = gbinder.ServiceManager('/dev/hwbinder')
        remote, _status = self.names.get_service_sync(f'{face}/slot{slot}')
        if not remote: return self.d.log('the radio does not answer')
        self.radio_client = gbinder.Client(remote, face); q = self.radio_client.new_request()
        q.append_int32(0x7a000000 + on); q.append_int32(on); self.radio_client.transact_sync_oneway(132, q)

    # ---- What everybody may see -------------------------------------------------

    def publish(self):
        sim, net, packet, mail = (self.p.get(f, {}) for f in ('SimManager', 'NetworkRegistration', 'ConnectionManager', 'MessageWaiting'))
        online = bool(self.modem.get('Online'))
        card = None
        if sim.get('Present'):
            state = CARD.get(sim.get('PinRequired', 'none'), 'unknown')
            if state == 'ready' and not sim.get('SubscriberIdentity'): state = 'unknown'  # still reading
            card = {'state': state, 'iccid': sim.get('CardIdentifier') or 'card', 'mcc': sim.get('MobileCountryCode'), 'mnc': sim.get('MobileNetworkCode'),
                    'spn': sim.get('ServiceProviderName') or None, 'msisdn': next(iter(sim.get('SubscriberNumbers') or []), None),
                    'locks': sim.get('LockedPins') or [], 'tries': sim.get('Retries') or {}, 'fdn': bool(sim.get('FixedDialing'))}
        status = net.get('Status')
        on = status in ('registered', 'roaming')
        strength = net.get('Strength') if on else None
        network = {'mcc': net.get('MobileCountryCode'), 'mnc': net.get('MobileNetworkCode'), 'shortName': net.get('Name') or None, 'longName': net.get('Name') or None, 'state': 'connected'} if on else None
        voice = {'connected': on, 'state': NET.get(status, 'notSearching'), 'roaming': status == 'roaming', 'type': TECH.get(net.get('Technology')) if on else None,
                 # Without a card, or a network that wants it, the phone can only call for help.
                 'emergencyCallsOnly': online and not on and status != 'searching', 'network': network, 'relSignalStrength': strength,
                 'signalStrength': strength is not None and round(strength * 0.62 - 113) or None, 'cell': None}
        bearer = {'none': None, 'gprs': 'gprs', 'hsdpa+hsupa': 'hspa', 'hspa': 'hspa'}
        linked = any(p.get('State') in ('ready', 'online') for p in self.cell.values())
        data = {**voice, 'connected': linked, 'type': (bearer.get(packet.get('Bearer'), TECH.get(packet.get('Bearer'))) or voice['type']) if on else None}
        self.d.update('modem', {
            'radio': self.changing or ('enabled' if online else 'disabled') if self.path else None, 'card': card, 'voice': voice, 'data': data,
            'automatic': net.get('Mode') != 'manual', 'technologies': self.p.get('RadioSettings', {}).get('AvailableTechnologies') or ['gsm', 'umts', 'lte'],
            'voicemail': {'waiting': bool(mail.get('VoicemailWaiting')), 'count': mail.get('VoicemailMessageCount', 0), 'number': mail.get('VoicemailMailboxNumber') or None}})

    # ---- Calls ------------------------------------------------------------------

    def call_added(self, new, p, path=None):
        p = self.d.plain(p); state = p.get('State')
        if str(new) in self.calls or state not in CALL: return
        self.calls[str(new)] = {**p, 'out': state in ('dialing', 'alerting') or (state == 'active' and not p.get('IncomingLine')), 'begun': time.monotonic() if state == 'active' else None}
        self.show_calls()
        self.d.tell({'event': 'calls', 'message': 'telephony-new-call', 'detail': {}})

    def call_changed(self, name, value, path=None):
        c = self.calls.get(path)
        if not c: return
        c[str(name)] = self.d.plain(value)
        if name == 'State' and value == 'active' and not c['begun']: c['begun'] = time.monotonic()
        if name == 'State' and value == 'disconnected': return  # CallRemoved follows
        self.show_calls()

    def call_ending(self, reason, path=None): self.ended[path] = str(reason)

    def call_removed(self, gone, path=None):
        c = self.calls.pop(str(gone), None)
        if not c: return
        reason = self.ended.pop(str(gone), 'local')
        self.d.tell({'event': 'calls', 'ended': str(gone), 'reason': 'NormalCallClearing' if reason in ('local', 'remote') or c['begun'] else 'Unspecified'})
        self.show_calls()
        took = round((time.monotonic() - c['begun']) * 1000) if c['begun'] else 0
        self.d.tell({'event': 'calls', 'message': 'telephony-call-ended', 'detail': {
            'serviceId': 0, 'number': self.number(c), 'emergency': bool(c.get('Emergency')), 'duration': took,
            'direction': 'outgoing' if c['out'] else 'incoming', 'hangUpLocal': reason == 'local'}})

    @staticmethod
    def number(c):
        n = c.get('LineIdentification') or ''
        return '' if n.lower() in ('withheld', 'unknown', 'private') else n

    def show_calls(self):
        live = [c for c in self.calls.values() if c.get('State') not in ('incoming', 'waiting')]
        if not live: self.speaker = self.muted = False
        self.d.update('calls', {'speaker': self.speaker, 'muted': self.muted, 'list': [
            {'id': path, 'number': self.number(c), 'name': c.get('Name') or '', 'state': CALL.get(c.get('State'), 'connected'), 'emergency': bool(c.get('Emergency')),
             'conference': bool(c.get('Multiparty')), 'awayHeld': bool(c.get('RemoteHeld'))} for path, c in self.calls.items()]})
        self.d.call_sound(('speaker' if self.speaker else 'ear') if live else None, self.muted)

    def with_radio(self, go, failed, again=20):
        """In an emergency the radio goes on first."""
        if 'VoiceCallManager' in self.p and self.modem.get('Online'): return go()
        if not self.path or not again: return failed('RadioNotAvailable')
        if again == 20: self.put('Modem', 'Online', True, failed=lambda e: None)
        GLib.timeout_add(500, lambda: self.with_radio(go, failed, again - 1) and False)

    def op_calls_dial(self, a, done, failed):
        number = re.sub(r'[\s().\-/]', '', str(a['number']))
        if not re.fullmatch(r'\+?[0-9*#]{1,40}', number): return failed('BadNumberError')
        if any(CALL.get(c.get('State')) in ('dialing', 'alerting') for c in self.calls.values()): return failed('InvalidStateError')
        go = lambda: self.ask('VoiceCallManager', 'Dial', number, 'default', done=done, failed=failed, timeout=60)
        if a.get('emergency'): return self.with_radio(go, failed)
        go() if self.modem.get('Online') else failed('RadioNotAvailable')

    def op_calls_answer(self, a, done, failed):
        c = self.calls.get(a['id'], {})
        if c.get('State') == 'waiting':  # the other call goes on hold
            return self.ask('VoiceCallManager', 'HoldAndAnswer', done=done, failed=failed)
        self.ask('VoiceCall', 'Answer', done=done, failed=failed, path=a['id'])

    def op_calls_end(self, a, done, failed):
        if a['id'] not in self.calls: return done()
        self.ask('VoiceCall', 'Hangup', done=done, failed=failed, path=a['id'])

    def op_calls_swap(self, a, done, failed):
        waits = any(c.get('State') == 'waiting' for c in self.calls.values())
        self.ask('VoiceCallManager', 'HoldAndAnswer' if waits else 'SwapCalls', done=done, failed=failed)

    def op_calls_merge(self, a, done, failed): self.ask('VoiceCallManager', 'CreateMultiparty', done=lambda *_: done(), failed=failed)
    def op_calls_split(self, a, done, failed): self.ask('VoiceCallManager', 'PrivateChat', dbus.ObjectPath(a['id']), done=lambda *_: done(), failed=failed)
    def op_calls_end_together(self, a, done, failed): self.ask('VoiceCallManager', 'HangupMultiparty', done=done, failed=failed)
    def op_calls_tones(self, a, done, failed): self.ask('VoiceCallManager', 'SendTones', re.sub(r'[^0-9*#A-Da-d]', '', str(a['tones'])), done=done, failed=failed)

    def op_calls_sound(self, a, done, failed):
        self.speaker, self.muted = bool(a.get('speaker', self.speaker)), bool(a.get('muted', self.muted)); self.show_calls(); done()

    # ---- Radio and network ------------------------------------------------------

    def op_modem_radio(self, a, done, failed):
        on = self.radio = bool(a['on']); self.d.keep('radio', on)
        if on == bool(self.modem.get('Online')): return done()
        def bad(e): self.changing = None; self.publish(); failed(e)
        self.changing = 'enabling' if on else 'disabling'; self.publish()
        self.put('Modem', 'Online', on, done=done, failed=bad)

    def op_modem_about(self, a, done, failed): done({'imei': self.modem.get('Serial'), 'version': self.modem.get('Revision')})

    def op_modem_networks(self, a, done, failed):
        state = {'available': 'available', 'current': 'current', 'forbidden': 'forbidden'}
        self.ask('NetworkRegistration', 'Scan', timeout=180, failed=failed, done=lambda all: done([
            {'id': path, 'shortName': p.get('Name'), 'longName': p.get('Name'), 'mcc': p.get('MobileCountryCode'), 'mnc': p.get('MobileNetworkCode'), 'state': state.get(p.get('Status'), 'unknown')} for path, p in all]))

    def op_modem_select(self, a, done, failed):
        if a.get('id'): self.ask('NetworkOperator', 'Register', done=done, failed=failed, path=a['id'], timeout=120)
        else: self.ask('NetworkRegistration', 'Register', done=done, failed=failed, timeout=120)

    def op_modem_kind(self, a, done, failed):
        """Which kinds of network: any, gsm, umts or lte (that one and older)."""
        if a.get('kind'): return self.put('RadioSettings', 'TechnologyPreference', str(a['kind']), done=done, failed=failed)
        done(self.p.get('RadioSettings', {}).get('TechnologyPreference', 'any'))

    # ---- The card ---------------------------------------------------------------

    def op_modem_unlock(self, a, done, failed):
        kind = str(a['type'])
        if kind.startswith('puk'): self.ask('SimManager', 'ResetPin', kind, str(a['puk']), str(a['newPin']), done=done, failed=failed)
        else: self.ask('SimManager', 'EnterPin', kind, str(a['pin']), done=done, failed=failed)

    def op_modem_lock(self, a, done, failed):
        kind = str(a['type'])
        if a.get('newPin'): self.ask('SimManager', 'ChangePin', kind, str(a['pin']), str(a['newPin']), done=done, failed=failed)
        else: self.ask('SimManager', 'LockPin' if a['enabled'] else 'UnlockPin', kind, str(a['pin']), done=done, failed=failed)

    def op_modem_contacts(self, a, done, failed):
        def cards(text):
            found = []
            for card in re.split(r'END:VCARD', text):
                name = re.search(r'^FN[^:]*:(.*)$', card, re.M); numbers = re.findall(r'^TEL[^:]*:(.*)$', card, re.M)
                if name or numbers: found.append({'name': name[1].strip() if name else '', 'numbers': [n.strip() for n in numbers]})
            done(found)
        self.ask('Phonebook', 'Import', done=cards, failed=failed, timeout=120)

    # ---- What the operator does -------------------------------------------------

    def op_modem_mmi(self, a, done, failed):
        code = str(a['code'])
        if code == '*#06#': return done({'success': True, 'serviceCode': 'scImei', 'statusMessage': self.modem.get('Serial') or ''})
        m = re.fullmatch(r'\*\*0([45])(2?)\*(\d+)\*(\d+)\*(\d+)#', code)
        if m:
            kind, second, old, new, again = m.groups(); name = ('pin', 'puk')[kind == '5'] + second
            title = 'sc' + name.capitalize()
            bad = lambda text: done({'success': False, 'serviceCode': title, 'statusMessage': text, 'additionalInformation': self.p.get('SimManager', {}).get('Retries', {}).get(name)})
            if new != again: return bad('emMmiErrorMismatchPin')
            good = lambda *_: done({'success': True, 'serviceCode': title, 'statusMessage': 'smPinChanged' if kind == '4' else 'smPinUnblocked'})
            return self.ask('SimManager', 'ChangePin' if kind == '4' else 'ResetPin', name, old, new, done=good, failed=lambda e: bad('emMmiErrorPasswordIncorrect'))
        def answer(kind, value):
            if kind == 'USSD':
                more = self.p.get('SupplementaryServices', {}).get('State') == 'user-response'
                if more: self.ussd(value, True)
                return done({'success': True, 'serviceCode': 'scUssd', 'statusMessage': None if more else value})
            name = {'CallBarring': 'scCallBarring', 'CallForwarding': 'scCallForwarding', 'CallWaiting': 'scCallWaiting', 'CallingLinePresentation': 'scClip', 'CallingLineRestriction': 'scClir'}.get(kind, 'scUssd')
            what = value[0] if isinstance(value, list) and value else ''
            flat = str(value[1:]) if isinstance(value, list) else ''
            done({'success': True, 'serviceCode': name, 'statusMessage': DONE.get(what) or ('smServiceEnabled' if re.search(r"'(enabled|\+?\d{3,})'", flat) else 'smServiceDisabled')})
        self.ask('SupplementaryServices', 'Initiate', code, timeout=120, done=lambda *v: answer(*(v if len(v) == 2 else v[0])),
                 failed=lambda e: done({'success': False, 'serviceCode': 'scUssd', 'statusMessage': 'RequestNotSupported' if 'NotSupported' in e else 'GenericFailure'}))

    def ussd(self, text, asks): self.d.tell({'event': 'modem', 'message': 'ussd-received', 'detail': {'serviceId': 0, 'message': str(text), 'session': asks}})

    def op_modem_ussd(self, a, done, failed):
        if a.get('text') is None: return self.ask('SupplementaryServices', 'Cancel', done=done, failed=failed)
        def answer(text):
            more = self.p.get('SupplementaryServices', {}).get('State') == 'user-response'
            self.ussd(text, more); done()
        self.ask('SupplementaryServices', 'Respond', str(a['text']), done=answer, failed=failed, timeout=120)

    def op_modem_divert(self, a, done, failed):
        kind = DIVERT[int(a['reason'])]
        if 'number' in a:
            number = re.sub(r'[^+\d]', '', str(a['number'] or ''))
            return self.put('CallForwarding', kind, number, done=done, failed=failed)
        self.ask('CallForwarding', 'GetProperties', timeout=60, failed=failed, done=lambda p: done(
            {'number': p.get(kind) or '', 'seconds': p.get('VoiceNoReplyTimeout', 20) if kind == 'VoiceNoReply' else 0}))

    def op_modem_bar(self, a, done, failed):
        program = int(a['program']); name = BARRING[program]
        if 'enabled' in a:
            return self.ask('CallBarring', 'SetProperty', name, dbus.String(BARRED[program] if a['enabled'] else 'disabled', variant_level=1), str(a['password']), done=done, failed=failed, timeout=60)
        self.ask('CallBarring', 'GetProperties', timeout=60, failed=failed, done=lambda p: done(p.get(name) in (BARRED[program], 'all', 'always')))

    def op_modem_bar_password(self, a, done, failed): self.ask('CallBarring', 'ChangePassword', str(a['pin']), str(a['newPin']), done=done, failed=failed, timeout=60)

    def op_modem_settings(self, a, done, failed):
        """Call waiting, and whether others see the number."""
        if 'waiting' in a: return self.put('CallSettings', 'VoiceCallWaiting', 'enabled' if a['waiting'] else 'disabled', done=done, failed=failed)
        if 'hide' in a: return self.put('CallSettings', 'HideCallerId', ('default', 'enabled', 'disabled')[int(a['hide'])], done=done, failed=failed)
        self.ask('CallSettings', 'GetProperties', timeout=60, failed=failed, done=lambda p: done(
            {'waiting': p.get('VoiceCallWaiting') == 'enabled', 'hide': {'enabled': 1, 'disabled': 2}.get(p.get('HideCallerId'), 0), 'network': p.get('CallingLineRestriction', 'unknown')}))

    # ---- Mobile data ------------------------------------------------------------

    def op_modem_data(self, a, done, failed):
        self.want.update({k: a[k] for k in ('on', 'roaming', 'apn') if k in a}); self.data(); done()

    def data(self):
        """ofono speaks with the network, connman makes the connection of it. Data
        is on or off there; ofono's own side it always keeps on."""
        packet = self.p.get('ConnectionManager')
        if not packet or self.want['apn'] is False or self.clearing: return
        if packet.get('RoamingAllowed') != self.want['roaming']: self.put('ConnectionManager', 'RoamingAllowed', bool(self.want['roaming']))
        self.ask('ConnectionManager', 'GetContexts', done=self.point, failed=lambda e: self.connect())

    def connect(self):
        """Only with the right access point."""
        self.switch(self.want['on'])
        for path, p in self.cell.items(): self.link(path, p)

    def point(self, contexts):
        """ofono knows the access point that fits the card. Only one that somebody chose in Settings takes its place."""
        apn, imsi = self.want['apn'], self.p.get('SimManager', {}).get('SubscriberIdentity')
        # ofono keeps the access point of each card, so this has to be known of each, too.
        card, whose = imsi and hashlib.sha256(imsi.encode()).hexdigest()[:16], self.d.setting('apn', {})
        def note(who):
            if card and whose.get(card) != who: self.d.keep('apn', {**whose, card: who})
        if not apn:
            if not card or whose.get(card) == 'ofono' or card in self.cleared: return self.connect()
            self.cleared.add(card); return self.back_to_ofono(lambda: note('ofono'))
        note('Settings'); self.cleared.discard(card)
        path, now = next(((path, p) for path, p in contexts if p.get('Type') == 'internet'), (None, None))
        if not path: return self.ask('ConnectionManager', 'AddContext', 'internet', done=lambda new: self.point([(new, {'Type': 'internet'})]))
        new = {'AccessPointName': apn.get('apn') or '', 'Username': apn.get('user') or '', 'Password': apn.get('password') or ''}
        if all(now.get(k, '') == v for k, v in new.items()): return self.connect()
        def fill(*_):
            for k, v in new.items(): self.put('ConnectionContext', k, v, path=path)
            self.connect()
        self.put('ConnectionContext', 'Active', False, done=fill, failed=fill, path=path) if now.get('Active') else fill()

    def back_to_ofono(self, done):
        """Forgets what was written there, also by an older Anser that guessed. Only while data is off."""
        self.clearing = True
        def end(error=None):
            self.clearing = False; self.d.log('access point:', error) if error else done()
            self.put('ConnectionManager', 'Powered', True); self.data()
        def clear(left=9):
            # connman puts ofono's side on again whenever somebody puts it off. So both are ready before the first goes.
            off, reset = (dbus.lowlevel.MethodCallMessage(OFONO, self.path or '/', f'{OFONO}.ConnectionManager', m) for m in ('SetProperty', 'ResetContexts'))
            off.append('Powered', dbus.Boolean(False), signature='sv'); off.set_no_reply(True)
            def answer(m):
                if m.get_type() != dbus.lowlevel.MESSAGE_TYPE_ERROR: end()
                elif left: GLib.timeout_add(500, clear, left - 1)
                else: end(m.get_error_name())
            self.bus.send_message(off); self.bus.send_message_with_reply(reset, answer)
        self.switch(False); GLib.timeout_add(300, clear)  # the connection has to end first

    def connman(self, path, face, method, *what, done=None, failed=None):
        getattr(dbus.Interface(self.bus.get_object(CONNMAN, path, introspect=False), f'{CONNMAN}.{face}'), method)(
            *what, timeout=60, reply_handler=lambda *a: done and done(*[self.d.plain(x) for x in a]), error_handler=lambda e: (self.d.log(f'mobile data, {method}:', e.get_dbus_name()), failed and failed()))

    def connman_came(self, owner):
        self.cell = {}
        if owner: self.connman('/', 'Manager', 'GetServices', done=lambda all: self.services(all, []))

    def switch(self, on):
        def one(path, p):
            if p.get('Type') == 'cellular' and bool(p.get('Powered')) != on: self.connman(path, 'Technology', 'SetProperty', 'Powered', dbus.Boolean(on, variant_level=1))
        self.connman('/', 'Manager', 'GetTechnologies', done=lambda all: [one(path, self.d.plain(p)) for path, p in all])

    def services(self, changed, removed):
        for path in removed: self.cell.pop(str(path), None)
        for path, p in changed:
            p = self.d.plain(p)
            if str(path) in self.cell: self.cell[str(path)].update(p)
            elif p.get('Type') == 'cellular': self.cell[str(path)] = p; self.link(str(path), p)
        self.publish()

    def service_changed(self, name, value, path=None):
        if path in self.cell: self.cell[path][str(name)] = self.d.plain(value); self.publish()

    def link(self, path, p):
        """connman connects by itself only what was connected before: a new card has to be, once."""
        def always(): self.connman(path, 'Service', 'SetProperty', 'AutoConnect', dbus.Boolean(True, variant_level=1))
        def later(): GLib.timeout_add_seconds(30, lambda: path in self.cell and self.link(path, self.cell[path]))
        if self.want['on'] and p.get('State') in ('idle', 'failure', 'disconnect'): self.connman(path, 'Service', 'Connect', done=always, failed=later)


start = Phone
