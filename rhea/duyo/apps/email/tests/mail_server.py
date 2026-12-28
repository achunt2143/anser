#!/usr/bin/env python3
"""Mail servers that exist only on this computer, for trying out E-Mail: IMAP, POP3 and SMTP on 127.0.0.1.

    mail_server.py [--many 500] [--cert cert.pem --key key.pem]

    IMAP 9143   POP3 9110   SMTP 9587     plain, and STARTTLS when there is a certificate
    IMAP 9993   POP3 9995   SMTP 9465     TLS, only with a certificate
    HTTP 9080   GET /state  what is in the mailbox now    POST /new  puts the message in the body into the inbox

The user is ada@mail.test (or ada), the password "pretend". What is sent to somebody at mail.test comes into the inbox; everything else is
only kept, and shown in /state. Nothing is ever passed on.
"""
import argparse, asyncio, base64, datetime, email, email.policy, email.utils, json, re, ssl, sys, time

PASSWORD = 'pretend'
USERS = ('ada', 'ada@mail.test')
MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()


class Mail:
    def __init__(self, uid, raw, when, flags=()):
        self.uid, self.raw, self.when, self.flags = uid, raw, when, set(flags)
        self.parsed = email.message_from_bytes(raw, policy=email.policy.compat32)


class Folder:
    def __init__(self, name, use=''):
        self.name, self.use, self.mails, self.next, self.validity = name, use, [], 1, int(time.time())

    def add(self, raw, when=None, flags=()):
        mail = Mail(self.next, raw, when or time.time(), flags)
        self.next += 1
        self.mails.append(mail)
        for session in list(sessions):
            session.changed(self)
        return mail


folders = {f.name: f for f in [Folder('INBOX'), Folder('Drafts', '\\Drafts'), Folder('Sent', '\\Sent'), Folder('Junk', '\\Junk'), Folder('Trash', '\\Trash'),
                               Folder('Archive', '\\Archive'), Folder('Projects'), Folder('Projects/Rockets')]}
sent, sessions, log = [], set(), []
broken = {'smtp': '', 'login': False}


def text(sender, subject, body, *, days=0.0, to='Ada Lovelace <ada@mail.test>', more='', kind='text/plain'):
    when = time.time() - days * 86400
    return (f'From: {sender}\r\nTo: {to}\r\nSubject: {subject}\r\nDate: {email.utils.formatdate(when)}\r\nMessage-ID: <{abs(hash((subject, when)))}@mail.test>\r\n'
            f'{more}MIME-Version: 1.0\r\nContent-Type: {kind}; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n{body}').encode(), when


RED = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEUlEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC'


def fill(many):
    """The same letters have the same numbers each time; what comes later never gets one that was used before."""
    for folder in folders.values():
        folder.validity = 1000 + many
    inbox = folders['INBOX']
    for n in range(many, 0, -1):
        raw, when = text(f'Writer {n % 23} <writer{n % 23}@example.org>', f'Letter {n}', f'This is letter number {n}.\r\n\r\nIt has a second line.\r\n', days=3 + n * 0.11)
        inbox.add(raw, when, () if n % 7 == 0 else ('\\Seen',))
    page = ('<html><head><script>document.title="ran"</script></head><body style="width:600px"><h1 style="color:#c00">The weekly paper</h1>'
            '<p onclick="alert(1)">Hello <b>Ada</b>, <a href="https://example.org/story">read the story</a>.</p><img src="https://example.org/seen.gif" width="30" height="30">'
            '<img src="cid:red" width="40" height="40"><table width="580"><tr><td>One</td><td>Two</td><td>Three</td></tr></table></body></html>')
    raw, when = text('The Paper <paper@example.org>', 'The weekly paper', '', days=1.4)
    head = raw.decode().split('MIME-Version')[0]
    inbox.add((f'{head}MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="rr"\r\n\r\n--rr\r\nContent-Type: multipart/alternative; boundary="aa"\r\n\r\n'
               f'--aa\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nThe weekly paper as plain text.\r\n--aa\r\nContent-Type: text/html; charset=utf-8\r\n\r\n{page}\r\n--aa--\r\n'
               f'--rr\r\nContent-Type: image/png\r\nContent-ID: <red>\r\nContent-Disposition: inline; filename="red.png"\r\nContent-Transfer-Encoding: base64\r\n\r\n{RED}\r\n--rr--\r\n').encode(), when)
    raw, when = text('Charles Babbage <charles@example.org>', '=?utf-8?B?' + base64.b64encode('Pläne für die Maschine'.encode()).decode() + '?=', '', days=0.3, to='ada@mail.test, Mary Somerville <mary@example.org>',
                     more='Cc: Luigi <luigi@example.org>\r\n')
    head = raw.decode().split('MIME-Version')[0]
    note = base64.encodebytes(b'Name,Teeth\nWheel A,40\nWheel B,60\n').decode().replace('\n', '\r\n')
    inbox.add((f'{head}MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="mm"\r\n\r\n--mm\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n'
               f'Dear Ada,\r\n\r\nhere are the plans. See https://example.org/engine or write to mary@example.org.\r\n\r\nYours, Charles\r\n\r\n> When will it be ready?\r\n> I am curious.\r\n>> Soon.\r\n\r\n-- \r\nCharles Babbage\r\nLondon\r\n'
               f'--mm\r\nContent-Type: text/csv; name="wheels.csv"\r\nContent-Disposition: attachment; filename="wheels.csv"\r\nContent-Transfer-Encoding: base64\r\n\r\n{note}\r\n'
               f'--mm\r\nContent-Type: image/png; name="red.png"\r\nContent-Disposition: attachment; filename="red.png"\r\nContent-Transfer-Encoding: base64\r\n\r\n{RED}\r\n--mm--\r\n').encode(), when)
    raw, when = text('Mary Somerville <mary@example.org>', 'Tea on Friday?', 'Shall we meet at four?\r\n\r\nMary\r\n', days=0.05)
    inbox.add(raw, when)
    raw, when = text('Ada Lovelace <ada@mail.test>', 'Notes', 'My notes.\r\n', days=2, to='Charles Babbage <charles@example.org>')
    folders['Sent'].add(raw, when, ('\\Seen',))
    raw, when = text('Rocket Club <club@example.org>', 'Launch', 'On Sunday.\r\n', days=4)
    folders['Projects/Rockets'].add(raw, when)
    for folder in folders.values():
        folder.next = int(time.time()) - 1_700_000_000


# ---- What IMAP says about a message

def quote(value):
    if value is None:
        return 'NIL'
    value = str(value).replace('\r', '').replace('\n', '')
    return '"' + value.replace('\\', '\\\\').replace('"', '\\"') + '"'


def people(value):
    pairs = [p for p in email.utils.getaddresses([str(value)]) if p[1]] if value else []
    return '(' + ''.join(f'({quote(n or None)} NIL {quote(a.partition("@")[0])} {quote(a.partition("@")[2])})' for n, a in pairs) + ')' if pairs else 'NIL'


def envelope(m):
    sender = m['From']
    return '(' + ' '.join([quote(m['Date']), quote(m['Subject']), people(sender), people(m['Sender'] or sender), people(m['Reply-To'] or sender), people(m['To']), people(m['Cc']),
                           people(m['Bcc']), quote(m['In-Reply-To']), quote(m['Message-ID'])]) + ')'


def params(pairs):
    return '(' + ' '.join(f'{quote(k)} {quote(v)}' for k, v in pairs) + ')' if pairs else 'NIL'


def structure(m):
    given = m.get_params() or []
    where = m.get_content_disposition()
    place = f'({quote(where)} {params([("filename", m.get_filename())] if m.get_filename() else [])})' if where else 'NIL'
    if m.is_multipart():
        return '(' + ''.join(structure(p) for p in m.get_payload()) + f' {quote(m.get_content_subtype())} {params(given[1:])} {place} NIL)'
    body = m.get_payload().encode('utf-8', 'surrogateescape')
    kind = [quote(m.get_content_maintype()), quote(m.get_content_subtype()), params(given[1:]) if given else '("charset" "us-ascii")', quote(m['Content-ID']), 'NIL',
            quote((m['Content-Transfer-Encoding'] or '7bit').strip()), str(len(body))]
    if m.get_content_maintype() == 'text':
        kind.append(str(body.count(b'\n')))
    return '(' + ' '.join(kind + ['NIL', place, 'NIL']) + ')'


def section(mail, name):
    head, _, body = mail.raw.partition(b'\r\n\r\n')
    name = name.upper()
    if name == '':
        return mail.raw
    if name == 'HEADER':
        return head + b'\r\n\r\n'
    if name == 'TEXT':
        return body
    if name.startswith('HEADER.FIELDS'):
        wanted = name[name.index('(') + 1:name.index(')')].split()
        return ''.join(f'{k}: {v}\r\n' for k, v in mail.parsed.items() if k.upper() in wanted).encode('utf-8', 'surrogateescape') + b'\r\n'
    part = mail.parsed
    numbers = name.split('.')
    mime = numbers[-1] == 'MIME'
    for n in numbers[:-1] if mime else numbers:
        if part.is_multipart():
            part = part.get_payload()[int(n) - 1]
    if mime:
        return ''.join(f'{k}: {v}\r\n' for k, v in part.items()).encode() + b'\r\n'
    return part.get_payload().encode('utf-8', 'surrogateescape')


def words(line):
    """An IMAP command's words: strings, lists as one word, and what is between."""
    return [w[1:-1].replace('\\"', '"').replace('\\\\', '\\') if w.startswith('"') else w
            for w in re.findall(r'"(?:[^"\\]|\\.)*"|\((?:[^()]|\([^()]*\))*\)|(?:BODY[^\s\[]*\[[^\]]*\](?:<[^>]*>)?)|[^\s]+', line)]


def chosen(spec, numbers):
    """Which of `numbers` a set such as 1:4,7,9:* means."""
    top, wanted = max(numbers, default=0), set()
    for part in spec.split(','):
        a, _, b = part.partition(':')
        a = top if a == '*' else int(a)
        b = a if not b else top if b == '*' else int(b)
        wanted |= {n for n in numbers if min(a, b) <= n <= max(a, b)}
    return wanted


def day(value):
    d, m, y = value.split('-')
    return datetime.date(int(y), MONTHS.index(m.title()) + 1, int(d))


class Session:
    """What the three servers have in common: lines, and TLS from a word on."""
    def __init__(self, reader, writer, context):
        self.reader, self.writer, self.context = reader, writer, context
        self.secure = writer.get_extra_info('ssl_object') is not None

    def say(self, line):
        self.writer.write(line if isinstance(line, bytes) else line.encode('utf-8', 'surrogateescape') + b'\r\n')

    async def line(self):
        raw = await self.reader.readline()
        return raw.decode('utf-8', 'surrogateescape').rstrip('\r\n') if raw else None

    async def go_secure(self):
        await self.writer.drain()
        await self.writer.start_tls(self.context)
        self.secure = True

    def changed(self, folder):
        pass


class Imap(Session):
    folder = None

    def able(self):
        return 'IMAP4rev1 UIDPLUS SPECIAL-USE NAMESPACE ID AUTH=PLAIN' + (' STARTTLS' if self.context and not self.secure else '')

    def changed(self, folder):
        if folder is self.folder and getattr(self, 'idle', False):
            self.say(f'* {len(folder.mails)} EXISTS')

    async def run(self):
        self.say(f'* OK [CAPABILITY {self.able()}] ready')
        while (line := await self.line()) is not None:
            while (m := re.search(r'\{(\d+)\+?\}$', line)):
                if not line.endswith('+}'):
                    self.say('+ go on')
                data = await self.reader.readexactly(int(m[1]))
                self.literal = data
                rest = await self.line()
                line = line[:m.start()] + (quote(data.decode('utf-8', 'surrogateescape')) if len(data) < 500 else '{literal}') + rest
            tag, _, rest = line.partition(' ')
            what, _, rest = rest.partition(' ')
            what = what.upper()
            uid = what == 'UID'
            if uid:
                what, _, rest = rest.partition(' ')
                what = what.upper()
            log.append(f'IMAP {what} {rest if what not in ("LOGIN", "AUTHENTICATE") else ""}'[:200])
            act = getattr(self, 'do_' + what.lower(), None)
            if not act:
                self.say(f'{tag} BAD unknown')
                continue
            try:
                done = await act(tag, rest, uid)
            except (ValueError, KeyError, IndexError) as error:
                self.say(f'{tag} BAD {type(error).__name__}')
                continue
            if done is not False:
                self.say(f'{tag} {done or "OK done"}')
            await self.writer.drain()
            if what == 'LOGOUT':
                break

    async def do_capability(self, *_):
        self.say(f'* CAPABILITY {self.able()}')

    async def do_id(self, *_):
        self.say('* ID ("name" "stand-in")')

    async def do_noop(self, *_):
        if self.folder:
            self.say(f'* {len(self.folder.mails)} EXISTS')

    async def do_logout(self, *_):
        self.say('* BYE')

    async def do_starttls(self, tag, *_):
        self.say(f'{tag} OK begin')
        await self.go_secure()
        return False

    def let_in(self, user, password):
        return f'OK [CAPABILITY {self.able()}] welcome' if user in USERS and password == PASSWORD and not broken['login'] else 'NO [AUTHENTICATIONFAILED] Authentication failed.'

    async def do_login(self, tag, rest, _):
        return self.let_in(*words(rest)[:2])

    async def do_authenticate(self, tag, rest, _):
        given = rest.split()
        if len(given) < 2:
            self.say('+ ')
            given.append(await self.line())
        _, user, password = base64.b64decode(given[1]).decode().split('\0')
        return self.let_in(user, password)

    async def do_namespace(self, *_):
        self.say('* NAMESPACE (("" "/")) NIL NIL')

    async def do_list(self, tag, rest, _, word='LIST'):
        pattern = words(rest)[1]
        if pattern == '':
            self.say(f'* {word} (\\Noselect) "/" ""')
        for f in folders.values():
            if pattern in ('*', f.name) or (pattern == '%' and '/' not in f.name):
                child = '\\HasChildren' if any(o.startswith(f.name + '/') for o in folders) else '\\HasNoChildren'
                self.say(f'* {word} ({child}{" " + f.use if f.use and word == "LIST" else ""}) "/" {quote(f.name)}')

    async def do_lsub(self, tag, rest, uid):
        await self.do_list(tag, rest, uid, 'LSUB')

    async def do_create(self, tag, rest, _):
        name = words(rest)[0]
        folders[name] = Folder(name)

    async def do_subscribe(self, *_):
        pass

    async def do_select(self, tag, rest, _):
        self.folder = folders.get(words(rest)[0])
        if not self.folder:
            return 'NO there is none'
        f = self.folder
        for line in (f'* {len(f.mails)} EXISTS', '* 0 RECENT', '* FLAGS (\\Seen \\Answered \\Flagged \\Deleted \\Draft $Forwarded)', '* OK [PERMANENTFLAGS (\\Seen \\Answered \\Flagged \\Deleted \\Draft \\*)] ok',
                     f'* OK [UIDVALIDITY {f.validity}] ok', f'* OK [UIDNEXT {f.next}] ok'):
            self.say(line)
        return 'OK [READ-WRITE] selected'

    do_examine = do_select

    async def do_close(self, *_):
        self.folder = None

    async def do_idle(self, tag, *_):
        self.idle = True
        self.say('+ idling')
        await self.line()
        self.idle = False

    def picked(self, spec, uid):
        mails = self.folder.mails
        wanted = chosen(spec, [m.uid for m in mails] if uid else list(range(1, len(mails) + 1)))
        return [(n, m) for n, m in enumerate(mails, 1) if (m.uid if uid else n) in wanted]

    async def do_search(self, tag, rest, uid):
        terms, found = words(rest), []
        for n, m in enumerate(self.folder.mails, 1):
            ok, i, on = True, 0, datetime.datetime.fromtimestamp(m.when, datetime.timezone.utc).date()
            while i < len(terms):
                word, flip = terms[i].upper(), False
                if word == 'NOT':
                    flip, i = True, i + 1
                    word = terms[i].upper()
                if word in ('SINCE', 'BEFORE', 'ON'):
                    i += 1
                    limit = day(terms[i])
                    fits = on >= limit if word == 'SINCE' else on < limit if word == 'BEFORE' else on == limit
                elif word == 'UID':
                    i += 1
                    fits = m.uid in chosen(terms[i], [x.uid for x in self.folder.mails])
                elif word.lstrip('UN') in ('DELETED', 'SEEN') or word in ('DELETED', 'SEEN', 'UNDELETED', 'UNSEEN'):
                    has = '\\' + word.removeprefix('UN').title() in m.flags
                    fits = not has if word.startswith('UN') else has
                elif word == 'ALL':
                    fits = True
                else:
                    raise ValueError(word)
                ok, i = ok and fits != flip, i + 1
            if ok:
                found.append(m.uid if uid else n)
        self.say('* SEARCH' + ''.join(f' {n}' for n in found))

    async def do_fetch(self, tag, rest, uid):
        spec, _, what = rest.partition(' ')
        items = words(what[1:-1] if what.startswith('(') else what)
        for n, m in self.picked(spec, uid):
            out = f'* {n} FETCH ('.encode()
            for at, item in enumerate(items + (['UID'] if uid and 'UID' not in [i.upper() for i in items] else [])):
                name = item.upper()
                out += b' ' if at else b''
                if name == 'UID':
                    out += f'UID {m.uid}'.encode()
                elif name == 'FLAGS':
                    out += f'FLAGS ({" ".join(sorted(m.flags))})'.encode()
                elif name == 'INTERNALDATE':
                    t = time.gmtime(m.when)
                    out += f'INTERNALDATE "{t.tm_mday:2d}-{MONTHS[t.tm_mon - 1]}-{t.tm_year} {t.tm_hour:02d}:{t.tm_min:02d}:{t.tm_sec:02d} +0000"'.encode()
                elif name == 'RFC822.SIZE':
                    out += f'RFC822.SIZE {len(m.raw)}'.encode()
                elif name == 'ENVELOPE':
                    out += f'ENVELOPE {envelope(m.parsed)}'.encode()
                elif name == 'BODYSTRUCTURE':
                    out += f'BODYSTRUCTURE {structure(m.parsed)}'.encode()
                elif (b := re.fullmatch(r'BODY(?:\.PEEK)?\[(.*)\](?:<(\d+)\.(\d+)>)?', item, re.I)):
                    data = section(m, b[1])
                    start = ''
                    if b[2]:
                        data, start = data[int(b[2]):int(b[2]) + int(b[3])], f'<{b[2]}>'
                    out += f'BODY[{b[1]}]{start} {{{len(data)}}}\r\n'.encode() + data
                else:
                    raise ValueError(name)
            self.say(out + b')\r\n')

    async def do_store(self, tag, rest, uid):
        spec, how, flags = words(rest)
        flags = set(flags.strip('()').split())
        for n, m in self.picked(spec, uid):
            m.flags = m.flags | flags if how[0] == '+' else m.flags - flags if how[0] == '-' else flags
            if 'SILENT' not in how.upper():
                self.say(f'* {n} FETCH (UID {m.uid} FLAGS ({" ".join(sorted(m.flags))}))')

    async def do_copy(self, tag, rest, uid):
        spec, name = words(rest)
        target = folders.get(name)
        if not target:
            return 'NO [TRYCREATE] there is none'
        old = [m for _, m in self.picked(spec, uid)]
        new = [target.add(m.raw, m.when, m.flags).uid for m in old]
        return f'OK [COPYUID {target.validity} {",".join(str(m.uid) for m in old)} {",".join(map(str, new))}] copied' if old else None

    async def do_expunge(self, tag, rest, uid):
        for n in range(len(self.folder.mails), 0, -1):
            if '\\Deleted' in self.folder.mails[n - 1].flags:
                del self.folder.mails[n - 1]
                self.say(f'* {n} EXPUNGE')

    async def do_append(self, tag, rest, _):
        given = words(rest)
        flags = next((g.strip('()').split() for g in given if g.startswith('(')), ())
        mail = folders[given[0]].add(self.literal, None, flags)
        return f'OK [APPENDUID {folders[given[0]].validity} {mail.uid}] added'


class Smtp(Session):
    async def run(self):
        self.say('220 stand-in ESMTP')
        user, sender, to = False, '', []
        while (line := await self.line()) is not None:
            word = line.split(' ')[0].upper()
            log.append(f'SMTP {line if word != "AUTH" else "AUTH"}'[:200])
            if word == 'EHLO':
                able = ['stand-in', 'SIZE 30000000', 'AUTH PLAIN LOGIN', '8BITMIME'] + (['STARTTLS'] if self.context and not self.secure else [])
                for n, one in enumerate(able):
                    self.say(f'250{" " if n == len(able) - 1 else "-"}{one}')
            elif word == 'STARTTLS':
                self.say('220 go on')
                await self.go_secure()
            elif word == 'AUTH':
                how, _, given = line[5:].partition(' ')
                if how.upper() == 'PLAIN':
                    if not given:
                        self.say('334 ')
                        given = await self.line()
                    _, name, password = base64.b64decode(given).decode().split('\0')
                else:
                    self.say('334 VXNlcm5hbWU6')
                    name = base64.b64decode(await self.line()).decode()
                    self.say('334 UGFzc3dvcmQ6')
                    password = base64.b64decode(await self.line()).decode()
                user = name in USERS and password == PASSWORD and not broken['login']
                self.say('235 welcome' if user else '535 5.7.8 Authentication failed')
            elif word == 'MAIL':
                sender, to = line[10:], []
                self.say('250 ok' if user else '530 5.7.0 Authentication required')
            elif word == 'RCPT':
                address = re.search(r'<(.*?)>', line)[1]
                good = not address.startswith('nobody@')
                to += [address] if good else []
                self.say('250 ok' if good else '550 5.1.1 No such user')
            elif word == 'DATA':
                if broken['smtp']:
                    self.say(broken['smtp'])
                    continue
                self.say('354 go on')
                body = b''
                while (raw := await self.reader.readline()) not in (b'.\r\n', b''):
                    body += raw[1:] if raw.startswith(b'..') else raw
                if not raw:
                    break  # Only somebody who wanted to know whether it would be taken.
                sent.append({'to': to, 'raw': body.decode('utf-8', 'replace')})
                if any(a.endswith('@mail.test') for a in to):
                    folders['INBOX'].add(body)
                self.say('250 2.0.0 taken')
            elif word == 'QUIT':
                self.say('221 bye')
                break
            else:
                self.say('250 ok' if word in ('NOOP', 'RSET') else '502 what?')
            await self.writer.drain()


class Pop(Session):
    async def run(self):
        self.say('+OK <1.2@mail.test> ready')
        name, mails = '', []
        while (line := await self.line()) is not None:
            word, _, rest = line.partition(' ')
            word = word.upper()
            log.append(f'POP3 {line if word not in ("PASS", "AUTH", "APOP") else word}'[:200])
            if word == 'CAPA':
                self.say('+OK\r\nTOP\r\nUIDL\r\nUSER\r\nSASL PLAIN' + ('\r\nSTLS' if self.context and not self.secure else '') + '\r\n.')
            elif word == 'STLS':
                self.say('+OK go on')
                await self.go_secure()
            elif word == 'USER':
                name = rest
                self.say('+OK')
            elif word in ('PASS', 'AUTH'):
                password = rest
                if word == 'AUTH':
                    how, _, given = rest.partition(' ')
                    if not given:
                        self.say('+ ')
                        given = await self.line()
                    _, name, password = base64.b64decode(given).decode().split('\0')
                ok = name in USERS and password == PASSWORD and not broken['login']
                mails = list(folders['INBOX'].mails)
                self.say('+OK welcome' if ok else '-ERR [AUTH] wrong')
            elif word == 'STAT':
                self.say(f'+OK {len(mails)} {sum(len(m.raw) for m in mails)}')
            elif word in ('LIST', 'UIDL'):
                lines = [f'{n} {len(m.raw) if word == "LIST" else f"uid-{m.uid}"}' for n, m in enumerate(mails, 1)]
                if rest:
                    self.say(f'+OK {lines[int(rest) - 1]}' if 0 < int(rest) <= len(lines) else '-ERR no such message')
                else:
                    self.say('\r\n'.join(['+OK', *lines, '.']))
            elif word in ('RETR', 'TOP'):
                n, _, lines = rest.partition(' ')
                raw = mails[int(n) - 1].raw
                if word == 'TOP':
                    head, _, body = raw.partition(b'\r\n\r\n')
                    raw = head + b'\r\n\r\n' + b'\r\n'.join(body.split(b'\r\n')[:int(lines)])
                self.say(b'+OK\r\n' + re.sub(rb'(?m)^\.', b'..', raw) + (b'' if raw.endswith(b'\r\n') else b'\r\n') + b'.\r\n')
            elif word == 'DELE':
                self.say('+OK')
            elif word == 'QUIT':
                self.say('+OK bye')
                break
            else:
                self.say('+OK' if word in ('NOOP', 'RSET') else '-ERR what?')
            await self.writer.drain()


async def http(reader, writer):
    first = (await reader.readline()).decode().split(' ')
    length = 0
    while (line := (await reader.readline()).decode().strip()):
        if line.lower().startswith('content-length:'):
            length = int(line.split(':')[1])
    body = await reader.readexactly(length)
    answer = 'ok'
    if first[1] == '/new':
        given = json.loads(body)
        raw, when = text(given.get('from', 'Mary Somerville <mary@example.org>'), given.get('subject', 'New'), given.get('body', 'Hello.\r\n'))
        folders['INBOX'].add(raw, when)
    elif first[1] == '/break':
        broken.update(json.loads(body))
    elif first[1] == '/log':
        answer = '\n'.join(log)
    else:
        answer = json.dumps({'folders': {f.name: [{'uid': m.uid, 'subject': str(m.parsed['Subject']), 'flags': sorted(m.flags)} for m in f.mails[-12:]] for f in folders.values()}, 'sent': sent}, indent=1)
    data = answer.encode()
    writer.write(f'HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {len(data)}\r\nConnection: close\r\n\r\n'.encode() + data)
    await writer.drain()
    writer.close()


async def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument('--many', type=int, default=60)
    options.add_argument('--cert')
    options.add_argument('--key')
    given = options.parse_args()
    fill(given.many)
    context = None
    if given.cert:
        context = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
        context.load_cert_chain(given.cert, given.key)

    def serving(kind):
        async def one(reader, writer):
            session = kind(reader, writer, context)
            sessions.add(session)
            try:
                await session.run()
                await writer.drain()
            except (ConnectionError, asyncio.IncompleteReadError, ssl.SSLError) as error:
                log.append(f'{kind.__name__} ended: {error}')
            finally:
                sessions.discard(session)
                writer.close()
        return one

    for kind, plain, tls in ((Imap, 9143, 9993), (Pop, 9110, 9995), (Smtp, 9587, 9465)):
        await asyncio.start_server(serving(kind), '127.0.0.1', plain, limit=2 ** 26)
        if context:
            await asyncio.start_server(serving(kind), '127.0.0.1', tls, ssl=context, limit=2 ** 26)
    await asyncio.start_server(http, '127.0.0.1', 9080)
    print('ready', flush=True)
    await asyncio.Event().wait()

if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        sys.exit(0)
