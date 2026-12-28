#!/usr/bin/env python3
"""An ofono with a card, a network and people who call, to try the phone
without any of them. It takes the place of the real one on the system bus (stop
that first) and listens to lines on its input:
    ring 5550100 | theyanswer | theyhangup | text 5550100 Hello | alert Text
    signal 40 | roam | lost | back | card out | card pin | mail 2 | ussd Text
What the phone asks of it is written out."""
import sys, time
import dbus, dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib

O = 'org.ofono.'
def say(*what): print(time.strftime('%T'), *what, flush=True)
def error(name): return dbus.DBusException(name, name=O + 'Error.' + name)
def boxed(p): return dbus.Dictionary({k: dbus.Array(v, signature='s') if isinstance(v, list) else v for k, v in p.items()}, signature='sv')


class Call(dbus.service.Object):
    def __init__(self, modem, n, number, state, **more):
        self.path = f'/fake/voicecall{n:02}'; super().__init__(modem.bus, self.path); self.m = modem
        self.p = {'LineIdentification': number, 'Name': '', 'Multiparty': False, 'State': state, 'Emergency': False, **more}
    def become(self, state): self.p['State'] = state; self.PropertyChanged('State', state); say('call', self.p['LineIdentification'], state)
    def over(self, reason):
        self.DisconnectReason(reason); self.become('disconnected'); self.m.calls.remove(self); self.m.CallRemoved(dbus.ObjectPath(self.path)); self.remove_from_connection()
        rest = [c for c in self.m.calls if c.p['Multiparty']]
        if len(rest) == 1: rest[0].p['Multiparty'] = False; rest[0].PropertyChanged('Multiparty', False)
    @dbus.service.method(O + 'VoiceCall')
    def Answer(self): self.m.hold('active', 'held'); self.become('active')
    @dbus.service.method(O + 'VoiceCall')
    def Hangup(self): self.over('local')
    @dbus.service.method(O + 'VoiceCall', out_signature='a{sv}')
    def GetProperties(self): return self.p
    @dbus.service.signal(O + 'VoiceCall', signature='sv')
    def PropertyChanged(self, name, value): pass
    @dbus.service.signal(O + 'VoiceCall', signature='s')
    def DisconnectReason(self, reason): pass


class Message(dbus.service.Object):
    @dbus.service.signal(O + 'Message', signature='sv')
    def PropertyChanged(self, name, value): pass


class Modem(dbus.service.Object):
    def __init__(self, bus):
        self.bus, self.calls, self.n = bus, [], 0
        super().__init__(bus, '/fake')
        self.p = {
            'Modem': {'Online': False, 'Powered': True, 'Lockdown': False, 'Emergency': False, 'Serial': '000000000000000', 'Revision': 'fake', 'Type': 'hardware'},
            'SimManager': {'Present': True, 'PinRequired': 'none', 'SubscriberIdentity': '001010000000000', 'CardIdentifier': '8900000000000000001', 'MobileCountryCode': '001', 'MobileNetworkCode': '01',
                           'ServiceProviderName': 'Goose', 'SubscriberNumbers': ['5550199'], 'LockedPins': [], 'Retries': dbus.Dictionary({'pin': dbus.Byte(3), 'puk': dbus.Byte(10)}, signature='sy'), 'FixedDialing': False},
            'NetworkRegistration': {'Mode': 'auto', 'Status': 'registered', 'MobileCountryCode': '001', 'MobileNetworkCode': '01', 'Technology': 'lte', 'Name': 'Goose Mobile', 'Strength': dbus.Byte(72)},
            'VoiceCallManager': {'EmergencyNumbers': ['112', '911']}, 'MessageManager': {'ServiceCenterAddress': '+15550000'},
            'SupplementaryServices': {'State': 'idle'}, 'CellBroadcast': {'Powered': False, 'Topics': ''},
            'MessageWaiting': {'VoicemailWaiting': False, 'VoicemailMessageCount': dbus.Byte(0), 'VoicemailMailboxNumber': '5550111'},
            'CallSettings': {'VoiceCallWaiting': 'enabled', 'HideCallerId': 'default', 'CallingLineRestriction': 'off'},
            'CallForwarding': {'VoiceUnconditional': '', 'VoiceBusy': '5550111', 'VoiceNoReply': '', 'VoiceNoReplyTimeout': dbus.UInt16(20), 'VoiceNotReachable': ''},
            'CallBarring': {'VoiceIncoming': 'disabled', 'VoiceOutgoing': 'disabled'},
            'RadioSettings': {'TechnologyPreference': 'any', 'AvailableTechnologies': ['gsm', 'umts', 'lte']},
            'ConnectionManager': {'Attached': True, 'Bearer': 'lte', 'Powered': False, 'RoamingAllowed': False}, 'Phonebook': {}}
        self.provision(); self.faces()

    def provision(self): self.point = {'Name': 'Internet', 'Type': 'internet', 'Active': False, 'AccessPointName': 'goose.lte', 'Username': '', 'Password': '', 'Protocol': 'dual'}

    def faces(self):
        always = ['VoiceCallManager', 'SimManager']; ready = self.p['SimManager']['Present'] and self.p['SimManager']['PinRequired'] == 'none'
        some = ['CallSettings', 'CallForwarding', 'CallBarring', 'RadioSettings', 'SupplementaryServices', 'MessageWaiting', 'Phonebook', 'ConnectionManager']
        now = always + (some if ready else []) + (['NetworkRegistration', 'MessageManager', 'CellBroadcast'] if ready and self.p['Modem']['Online'] else [])
        self.put('Modem', 'Interfaces', [O + f for f in now])

    def put(self, face, name, value):
        self.p[face][name] = value
        getattr(self, 'Changed' + face, lambda *a: None)(name, dbus.Array(value, signature='s') if isinstance(value, list) else value)

    def hold(self, was, becomes):
        for c in self.calls:
            if c.p['State'] == was: c.become(becomes)

    def call(self, number, state):
        self.n += 1; c = Call(self, self.n, number, state); self.calls.append(c); self.CallAdded(dbus.ObjectPath(c.path), boxed(c.p)); say('call', number, state); return c

    # Voice calls
    @dbus.service.method(O + 'VoiceCallManager', in_signature='ss', out_signature='o')
    def Dial(self, number, hide):
        say('asked to dial', number)
        if number.endswith('0404'): raise error('Failed')
        self.hold('active', 'held'); c = self.call(number, 'dialing')
        GLib.timeout_add(900, lambda: c in self.calls and c.become('alerting') and False)
        if number.endswith('0486'): GLib.timeout_add(2500, lambda: c in self.calls and c.over('network') and False)
        else: GLib.timeout_add(3000, lambda: c in self.calls and c.p['State'] == 'alerting' and c.become('active') and False)
        return dbus.ObjectPath(c.path)
    @dbus.service.method(O + 'VoiceCallManager', out_signature='a(oa{sv})')
    def GetCalls(self): return [(dbus.ObjectPath(c.path), boxed(c.p)) for c in self.calls]
    @dbus.service.method(O + 'VoiceCallManager')
    def SwapCalls(self):
        if any(c.p['State'] == 'waiting' for c in self.calls): raise error('Failed')
        say('swap'); a = [c for c in self.calls if c.p['State'] == 'active']; h = [c for c in self.calls if c.p['State'] == 'held']
        for c in a: c.become('held')
        for c in h: c.become('active')
    @dbus.service.method(O + 'VoiceCallManager')
    def HoldAndAnswer(self): self.hold('active', 'held'); self.hold('waiting', 'active')
    @dbus.service.method(O + 'VoiceCallManager')
    def HangupMultiparty(self): [c.over('local') for c in [c for c in self.calls if c.p['Multiparty']]]  # chosen first: the last one alone is no conference any more
    @dbus.service.method(O + 'VoiceCallManager', out_signature='ao')
    def CreateMultiparty(self):
        for c in self.calls: c.p['Multiparty'] = True; c.PropertyChanged('Multiparty', True); c.p['State'] == 'active' or c.become('active')
        return [dbus.ObjectPath(c.path) for c in self.calls]
    @dbus.service.method(O + 'VoiceCallManager', in_signature='o', out_signature='ao')
    def PrivateChat(self, path):
        for c in self.calls: c.become('active' if c.path == path else 'held')
        one = next(c for c in self.calls if c.path == path); one.p['Multiparty'] = False; one.PropertyChanged('Multiparty', False); return []
    @dbus.service.method(O + 'VoiceCallManager', in_signature='s')
    def SendTones(self, tones): say('tones', tones)
    @dbus.service.signal(O + 'VoiceCallManager', signature='oa{sv}')
    def CallAdded(self, path, p): pass
    @dbus.service.signal(O + 'VoiceCallManager', signature='o')
    def CallRemoved(self, path): pass

    # Messages
    @dbus.service.method(O + 'MessageManager', in_signature='ss', out_signature='o')
    def SendMessage(self, to, text):
        say('text to', to, repr(text)); self.n += 1; path = f'/fake/message{self.n:02}'; m = Message(self.bus, path)
        GLib.timeout_add(1200, lambda: (m.PropertyChanged('State', 'failed' if to.endswith('0404') else 'sent'), m.remove_from_connection()) and False)
        return dbus.ObjectPath(path)
    @dbus.service.signal(O + 'MessageManager', signature='sa{sv}')
    def IncomingMessage(self, text, p): pass
    @dbus.service.signal(O + 'CellBroadcast', signature='sa{sv}')
    def EmergencyBroadcast(self, text, p): pass

    # The operator
    @dbus.service.method(O + 'SupplementaryServices', in_signature='s', out_signature='sv')
    def Initiate(self, code):
        say('code', code)
        if code == '*100#': return 'USSD', 'Your balance is 12 geese.'
        if code == '*101#': self.put('SupplementaryServices', 'State', 'user-response'); return 'USSD', '1 Bread\n2 Water'
        if code == '*#43#': return 'CallWaiting', dbus.Struct(('interrogation', dbus.Dictionary({'VoiceCallWaiting': 'enabled'}, signature='sv')), signature='sa{sv}')
        raise error('Failed')
    @dbus.service.method(O + 'SupplementaryServices', in_signature='s', out_signature='s')
    def Respond(self, text): self.put('SupplementaryServices', 'State', 'idle'); say('answer', text); return f'You chose {text}.'
    @dbus.service.method(O + 'SupplementaryServices')
    def Cancel(self): self.put('SupplementaryServices', 'State', 'idle')
    @dbus.service.signal(O + 'SupplementaryServices', signature='s')
    def NotificationReceived(self, text): pass
    @dbus.service.method(O + 'NetworkRegistration', out_signature='a(oa{sv})')
    def Scan(self): return [(dbus.ObjectPath('/fake/operator/00101'), boxed({'Name': 'Goose Mobile', 'Status': 'current', 'MobileCountryCode': '001', 'MobileNetworkCode': '01'})),
                            (dbus.ObjectPath('/fake/operator/00102'), boxed({'Name': 'Duck Net', 'Status': 'available', 'MobileCountryCode': '001', 'MobileNetworkCode': '02'}))]
    @dbus.service.method(O + 'Phonebook', out_signature='s')
    def Import(self): return 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Gray Goose\r\nTEL;TYPE=CELL:5550123\r\nEND:VCARD\r\nBEGIN:VCARD\r\nVERSION:3.0\r\nFN:Snow Goose\r\nTEL;TYPE=CELL:5550124\r\nEND:VCARD\r\n'
    @dbus.service.method(O + 'ConnectionManager', out_signature='a(oa{sv})')
    def GetContexts(self): return dbus.Array([(dbus.ObjectPath('/fake/context1'), boxed(self.point))], signature='(oa{sv})')
    @dbus.service.method(O + 'ConnectionManager')
    def ResetContexts(self):
        if self.p['ConnectionManager']['Powered']: raise error('NotAllowed')
        self.provision(); say('access point as provisioned')
    @dbus.service.method('org.ofono.ConnectionManager', in_signature='s', out_signature='o')
    def AddContext(self, kind): say('context for', kind); raise error('NotSupported')

    # The card
    @dbus.service.method(O + 'SimManager', in_signature='ss')
    def EnterPin(self, kind, pin):
        left = int(self.p['SimManager']['Retries']['pin'])
        if pin != '0000': self.put('SimManager', 'Retries', dbus.Dictionary({'pin': dbus.Byte(left - 1), 'puk': dbus.Byte(10)}, signature='sy')); raise error('IncorrectPassword')
        self.put('SimManager', 'Retries', dbus.Dictionary({'pin': dbus.Byte(3), 'puk': dbus.Byte(10)}, signature='sy')); self.put('SimManager', 'PinRequired', 'none'); self.faces()
    @dbus.service.method(O + 'SimManager', in_signature='ss')
    def LockPin(self, kind, pin):
        if pin != '0000': raise error('IncorrectPassword')
        self.put('SimManager', 'LockedPins', ['pin'])
    @dbus.service.method(O + 'SimManager', in_signature='ss')
    def UnlockPin(self, kind, pin):
        if pin != '0000': raise error('IncorrectPassword')
        self.put('SimManager', 'LockedPins', [])

    def heard(self, fd, why):
        line = sys.stdin.readline()
        if not line: return False
        word, _, rest = line.strip().partition(' ')
        live = next((c for c in reversed(self.calls)), None)
        if word == 'ring': self.call(rest, 'waiting' if self.calls else 'incoming')
        elif word == 'theyanswer' and live: live.become('active')
        elif word == 'theyhangup' and live: live.over('remote')
        elif word == 'text': n, _, t = rest.partition(' '); self.IncomingMessage(t.replace('\\n', '\n'), {'Sender': n, 'LocalSentTime': time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'SentTime': time.strftime('%Y-%m-%dT%H:%M:%S%z')})
        elif word == 'alert': self.EmergencyBroadcast(rest, {'Topic': dbus.UInt16(4371)})
        elif word == 'signal': self.put('NetworkRegistration', 'Strength', dbus.Byte(int(rest)))
        elif word in ('roam', 'lost', 'back'): self.put('NetworkRegistration', 'Status', {'roam': 'roaming', 'lost': 'searching', 'back': 'registered'}[word])
        elif word == 'card' and rest == 'out': self.put('SimManager', 'Present', False); self.faces()
        elif word == 'card': self.put('SimManager', 'Present', True); self.put('SimManager', 'PinRequired', 'pin' if rest == 'pin' else 'none'); self.faces()
        elif word == 'mail': self.put('MessageWaiting', 'VoicemailMessageCount', dbus.Byte(int(rest))); self.put('MessageWaiting', 'VoicemailWaiting', int(rest) > 0)
        elif word == 'ussd': self.NotificationReceived(rest)
        else: say('?', line.strip())
        return True


class Manager(dbus.service.Object):
    @dbus.service.method(O + 'Manager', out_signature='a(oa{sv})')
    def GetModems(self): return [(dbus.ObjectPath('/fake'), boxed(modem.p['Modem']))]


# dbus-python goes by the name of a function, and these are the same in all
# interfaces; so the raw messages are answered here.
def answer(bus, message):
    if message.get_path() == '/fake/context1' and message.get_member() == 'SetProperty':
        key, value = message.get_args_list()[:2]; modem.point[str(key)] = value; say('access point', key, value)
        bus.send_message(dbus.lowlevel.MethodReturnMessage(message)); return dbus.lowlevel.HANDLER_RESULT_HANDLED
    if message.get_path() != '/fake' or message.get_type() != 1: return dbus.lowlevel.HANDLER_RESULT_NOT_YET_HANDLED
    face, name = (message.get_interface() or '').removeprefix(O), message.get_member()
    if name not in ('GetProperties', 'SetProperty') or face not in modem.p: return dbus.lowlevel.HANDLER_RESULT_NOT_YET_HANDLED
    reply = dbus.lowlevel.MethodReturnMessage(message)
    if name == 'GetProperties': reply.append(boxed(modem.p[face]), signature='a{sv}'); bus.send_message(reply)
    else:
        key, value = message.get_args_list()[:2]; bus.send_message(reply)
        say('set', face, key, value); modem.put(face, str(key), value)
        if face == 'Modem' and key == 'Online': modem.faces()
    return dbus.lowlevel.HANDLER_RESULT_HANDLED


def changed(face):
    def f(self, name, value):
        m = dbus.lowlevel.SignalMessage('/fake', O + face, 'PropertyChanged'); m.append(name, value, signature='sv'); self.bus.send_message(m)
    return f


if __name__ == '__main__':
    import dbus.lowlevel
    DBusGMainLoop(set_as_default=True); bus = dbus.SystemBus()
    for face in ('Modem', 'SimManager', 'NetworkRegistration', 'MessageWaiting', 'RadioSettings', 'ConnectionManager', 'SupplementaryServices', 'CallForwarding', 'CallSettings', 'CellBroadcast'):
        setattr(Modem, 'Changed' + face, changed(face))
    modem = Modem(bus); manager = Manager(bus, '/')
    bus.add_message_filter(answer)
    name = dbus.service.BusName('org.ofono', bus, do_not_queue=True); say('here')
    GLib.io_add_watch(sys.stdin.fileno(), GLib.IO_IN | GLib.IO_HUP, modem.heard); GLib.MainLoop().run()
