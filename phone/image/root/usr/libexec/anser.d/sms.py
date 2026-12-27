"""Text messages and alerts, through ofono, and the messages kept so far.

They live in /userdata/anser/messages.db rather than with the apps, so that
nothing gets lost while Anser starts."""
import os, re, sqlite3, time
import dbus

FILE = '/userdata/anser/messages.db'
SHAPE = """
CREATE TABLE IF NOT EXISTS threads (id INTEGER PRIMARY KEY, key TEXT UNIQUE, number TEXT);
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, thread INTEGER, delivery TEXT, sender TEXT, receiver TEXT,
    body TEXT, class TEXT, time INTEGER, sent INTEGER, read INTEGER);
CREATE INDEX IF NOT EXISTS by_thread ON messages (thread, time);
"""
# Where alerts of the authorities arrive, and what else a network may announce.
TOPICS = '4370-4399,4352-4356,911,919'


def key(number):
    """The same person, with or without the country's number."""
    digits = re.sub(r'\D', '', number)
    return digits[-10:] if len(digits) >= 7 and not re.search(r'[A-Za-z]', number) else number.strip().lower()


class Messages:
    def __init__(self, d):
        self.d, self.phone = d, d.phone
        if 'modem' not in d.state: return
        d.update('sms', True); d.update('cell', True)
        new = not os.path.exists(FILE)
        self.db = sqlite3.connect(FILE, isolation_level=None); self.db.row_factory = sqlite3.Row
        if new: os.chmod(FILE, 0o600)
        self.db.executescript(SHAPE)
        # Whatever was on its way when the phone went off did not arrive.
        self.db.execute("UPDATE messages SET delivery='error' WHERE delivery='sending'")
        self.going = {}  # ofono's path -> our number
        self.phone.faces['CellBroadcast'] = self.alerts_on
        on = lambda f, signal, face: d.bus.add_signal_receiver(f, signal, 'org.ofono.' + face, 'org.ofono', path_keyword='path')
        on(self.came, 'IncomingMessage', 'MessageManager'); on(lambda text, p, path=None: self.came(text, p, flash=True), 'ImmediateMessage', 'MessageManager')
        on(self.moved, 'PropertyChanged', 'Message'); on(self.alert, 'IncomingBroadcast', 'CellBroadcast')
        on(lambda text, p, path=None: self.alert(text, p.get('Topic', 4371), p), 'EmergencyBroadcast', 'CellBroadcast')

    def thread(self, number):
        k = key(number)
        self.db.execute('INSERT OR IGNORE INTO threads (key, number) VALUES (?, ?)', (k, number))
        return self.db.execute('SELECT id FROM threads WHERE key = ?', (k,)).fetchone()[0]

    def add(self, number, body, delivery, kind='normal', sent=0):
        now = round(time.time() * 1000); mine = delivery != 'received'
        c = self.db.execute('INSERT INTO messages (thread, delivery, sender, receiver, body, class, time, sent, read) VALUES (?,?,?,?,?,?,?,?,?)',
                            (self.thread(number), delivery, None if mine else number, number if mine else None, body, kind, now, sent or now, int(mine)))
        return self.get(c.lastrowid)

    def get(self, number):
        row = self.db.execute('SELECT * FROM messages WHERE id = ?', (number,)).fetchone()
        return self.shape(row) if row else None

    def shape(self, m):
        card = ((self.d.state.get('modem') or {}).get('card') or {}).get('iccid')
        return {'type': 'sms', 'id': m['id'], 'threadId': m['thread'], 'iccId': card, 'delivery': m['delivery'],
                'deliveryStatus': 'success' if m['delivery'] == 'received' else 'not-applicable' if m['delivery'] != 'error' else 'error',
                'sender': m['sender'], 'receiver': m['receiver'], 'body': m['body'], 'messageClass': m['class'],
                'timestamp': m['time'], 'sentTimestamp': m['sent'], 'deliveryTimestamp': 0, 'read': bool(m['read'])}

    def tell(self, what, **more): self.d.tell({'event': 'sms', 'what': what, **more})

    # ---- From the network -------------------------------------------------------

    def came(self, text, p, path=None, flash=False):
        p = self.d.plain(p); sent = 0
        try: sent = round(time.mktime(time.strptime(p.get('LocalSentTime', '')[:19], '%Y-%m-%dT%H:%M:%S')) * 1000)
        except ValueError: pass
        m = self.add(p.get('Sender') or '', str(text), 'received', 'class-0' if flash else 'normal', sent)
        if flash: self.db.execute('DELETE FROM messages WHERE id = ?', (m['id'],))  # to be seen once, and never kept
        self.tell('received', messages=[m])
        self.d.tell({'event': 'sms', 'message': 'sms-received', 'detail': m}, keep=True)

    def alerts_on(self):
        self.phone.put('CellBroadcast', 'Topics', TOPICS, failed=lambda e: None)
        self.phone.put('CellBroadcast', 'Powered', True, failed=lambda e: self.d.log('alerts:', e))

    def alert(self, text, topic, p=None, path=None):
        self.d.tell({'event': 'cell', 'message': 'cellbroadcast-received', 'detail': {
            'serviceId': 0, 'gsmGeographicalScope': 'plmn', 'messageCode': 0, 'messageId': int(topic), 'language': 'en', 'body': str(text),
            'messageClass': 'normal', 'timestamp': round(time.time() * 1000), 'cdmaServiceCategory': None, 'etws': None}}, keep=True)

    # ---- To the network ---------------------------------------------------------

    def op_sms_send(self, a, done, failed):
        number, text = re.sub(r'[\s().\-/]', '', str(a['number'])), str(a['text'])
        if not number: return failed('InvalidAddressError')
        m = self.add(number, text, 'sending'); done(m); self.tell('sending', messages=[m])
        self.go(m)

    def op_sms_again(self, a, done, failed):
        m = self.get(int(a['id']))
        if not m or m['delivery'] != 'error': return failed('NotFoundError')
        self.state(m['id'], 'sending'); done(self.get(m['id'])); self.go(m)

    def go(self, m):
        n = m['id']
        if 'MessageManager' not in self.phone.p: return self.state(n, 'error', 'NoSignalError')
        def on_its_way(path): self.going[path] = n
        self.phone.ask('MessageManager', 'SendMessage', m['receiver'], m['body'], done=on_its_way, failed=lambda e: self.state(n, 'error', e), timeout=90)

    def moved(self, name, value, path=None):
        if name == 'State' and path in self.going and value in ('sent', 'failed'): self.state(self.going.pop(path), 'sent' if value == 'sent' else 'error')

    def state(self, n, delivery, why='GenericFailure'):
        self.db.execute('UPDATE messages SET delivery = ?, sent = ? WHERE id = ?', (delivery, round(time.time() * 1000), n))
        m = self.get(n)
        if not m: return  # deleted meanwhile
        self.tell({'sent': 'sent', 'error': 'failed'}.get(delivery, delivery), messages=[m], why=why if delivery == 'error' else None)
        if delivery == 'sent': self.d.tell({'event': 'sms', 'message': 'sms-sent', 'detail': m})

    # ---- What is kept -----------------------------------------------------------

    def op_sms_get(self, a, done, failed):
        m = self.get(int(a['id'])); done(m) if m else failed('NotFoundError')

    def op_sms_list(self, a, done, failed):
        where, what = ['1'], []
        for name, test in (('threadId', 'thread = ?'), ('from', 'time >= ?'), ('to', 'time <= ?'), ('delivery', 'delivery = ?'), ('read', 'read = ?')):
            if a.get(name) is not None: where.append(test); what.append(int(a[name]) if name != 'delivery' else str(a[name]))
        if a.get('numbers'):
            keys = [key(str(n)) for n in a['numbers']][:50]
            where.append(f"thread IN (SELECT id FROM threads WHERE key IN ({','.join('?' * len(keys))}))"); what += keys
        done([self.shape(m) for m in self.db.execute(f"SELECT * FROM messages WHERE {' AND '.join(where)} ORDER BY time {'DESC' if a.get('reverse') else 'ASC'}, id LIMIT 5000", what)])

    def op_sms_threads(self, a, done, failed):
        done([{'id': t['id'], 'body': t['body'], 'unreadCount': t['unread'], 'participants': [t['number']], 'timestamp': t['time'], 'lastMessageSubject': None, 'lastMessageType': 'sms'}
              for t in self.db.execute("""SELECT t.id, t.number, m.body, max(m.time) AS time, sum(m.read = 0) AS unread
                  FROM threads t JOIN messages m ON m.thread = t.id GROUP BY t.id ORDER BY time DESC""")])

    def op_sms_read(self, a, done, failed):
        self.db.execute('UPDATE messages SET read = ? WHERE id = ?', (int(bool(a['read'])), int(a['id']))); done(bool(a['read']))

    def op_sms_delete(self, a, done, failed):
        gone = []
        for n in a['ids']:
            m = self.get(int(n)); gone.append(bool(m))
            self.db.execute('DELETE FROM messages WHERE id = ?', (int(n),))
        empty = [t[0] for t in self.db.execute('SELECT id FROM threads WHERE id NOT IN (SELECT thread FROM messages)').fetchall()]
        self.db.execute('DELETE FROM threads WHERE id NOT IN (SELECT thread FROM messages)')
        done(gone); self.tell('deleted', ids=[int(n) for n in a['ids']], threads=empty)

    def op_sms_center(self, a, done, failed):
        self.phone.ask('MessageManager', 'GetProperties', done=lambda p: done(p.get('ServiceCenterAddress') or ''), failed=failed)


start = Messages
