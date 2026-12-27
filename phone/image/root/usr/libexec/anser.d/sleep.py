"""Sleep. While the screen is off and nothing is going on, the whole phone
stands still. A button, a call, a message or something from Wi-Fi wakes it, and
so does the next alarm. The kernel's own rules come first: as long as one of its
parts is busy, USB for example, it does not sleep.

The setting "sleep" in devices.json turns it off (false)."""
import os, threading, time
from gi.repository import GLib

COUNT, STATE = '/sys/power/wakeup_count', '/sys/power/state'
REST = 3    # so long it stays awake after it was woken…
HEAR = 10   # …and after something has happened, for the apps to deal with it
EARLY = 2   # seconds before an alarm
BOOTTIME_ALARM = 9


class Sleep:
    def __init__(self, d):
        self.d, self.until, self.next = d, 0, None
        self.go, self.times, self.slept, self.tried = threading.Event(), 0, 0.0, 0
        if not os.path.exists(COUNT) or not d.setting('sleep', True): return
        tell = d.tell
        def told(message, **more):
            if message.get('event') not in (None, 'woke'): self.hold(HEAR)
            tell(message, **more)
        d.tell = told
        self.clock = os.timerfd_create(BOOTTIME_ALARM, flags=os.TFD_NONBLOCK | os.TFD_CLOEXEC)
        GLib.io_add_watch(self.clock, GLib.IO_IN, self.rang)
        threading.Thread(target=self.run, daemon=True).start()
        d.update('sleep', True)

    def hold(self, seconds): self.until = max(self.until, time.monotonic() + seconds)

    def op_sleep_allow(self, a, done, failed):
        if a['on']: self.hold(REST); self.go.set()
        else: self.go.clear()
        done()

    def op_sleep_until(self, a, done, failed):
        """When the next alarm is due, in milliseconds since 1970."""
        self.next = a['at'] / 1000 if a.get('at') else None
        self.wind(); done()

    def op_sleep_about(self, a, done, failed):
        done({'allowed': self.go.is_set(), 'busy': self.busy(), 'times': self.times, 'seconds': round(self.slept), 'refused': self.tried - self.times,
              'alarm': self.next and round(self.next - time.time())})

    def wind(self): os.timerfd_settime(self.clock, initial=max(self.next - time.time() - EARLY, 0.01) if self.next else 0)

    def rang(self, *_):
        try: os.read(self.clock, 8)
        except BlockingIOError: pass
        self.hold(HEAR); self.d.tell({'event': 'woke'})
        return True

    def busy(self):
        s = self.d.state
        if not self.d.clients: return 'no Anser'
        if (s.get('calls') or {}).get('list'): return 'call'
        if (s.get('fm') or {}).get('on'): return 'radio'
        if (s.get('hotspot') or {}).get('on'): return 'hotspot'
        if (s.get('finger') or {}).get('adding') is not None: return 'finger'
        if any(getattr(p, 'transfers', None) for p in self.d.parts): return 'files'
        if time.monotonic() < self.until: return 'awake'

    # ---- In a thread of its own: the kernel lets both files wait ------------------

    def run(self):
        wrong = 0
        while True:
            self.go.wait()
            if self.busy(): time.sleep(0.5); continue
            try:
                with open(COUNT) as f: n = f.read()  # returns once nothing in the kernel is busy
                if not self.go.is_set() or self.busy(): continue
                with open(COUNT, 'w') as f: f.write(n)  # refused if something has happened since
                before = time.clock_gettime(time.CLOCK_BOOTTIME) - time.monotonic()
                self.tried += 1
                with open(STATE, 'w') as f: f.write('mem')
            except OSError: wrong += 1
            else:
                wrong = 0; self.times += 1; self.slept += time.clock_gettime(time.CLOCK_BOOTTIME) - time.monotonic() - before
                self.hold(REST); GLib.idle_add(self.woke)
            time.sleep(min(0.2 * 2 ** min(wrong, 8), 30))

    def woke(self):
        if self.next: self.wind()
        self.d.tell({'event': 'woke'})
        return False


start = Sleep
