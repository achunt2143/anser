"""The USB connection to a computer. If it drops for a moment, it can come back
at the slow speed of old devices, and then adb on the computer hangs. The phone
then plugs itself in anew; a second time only if that did not help."""
import glob, os, select, threading, time

PORT, GADGET = '/sys/class/udc', '/sys/kernel/config/usb_gadget'
SLOW, TRIES, CALM = 'full-speed', 3, 60


class Usb:
    def __init__(self, d, port=PORT, gadget=GADGET, wait=1.5):
        self.d, self.wait, self.again = d, wait, 0
        self.tries, self.last = 0, 0.0
        ports = sorted(os.listdir(port)) if os.path.isdir(port) else []
        if not ports: return
        self.name, self.folder, self.gadget = ports[0], f'{port}/{ports[0]}', gadget
        threading.Thread(target=self.run, daemon=True).start()

    def look(self):
        """Called whenever the port's state changes. True: plugged in anew."""
        if self.d.read(self.folder + '/state') != 'configured': return False
        time.sleep(self.wait)  # the computer may still be busy with it
        if self.d.read(self.folder + '/state') != 'configured' or self.d.read(self.folder + '/current_speed') != SLOW: return False
        now = time.monotonic()
        if now - self.last > CALM: self.tries = 0
        if self.tries >= TRIES: return False  # an old computer or hub: then slow is right
        self.tries += 1; self.last = now
        for file in glob.glob(self.gadget + '/*/UDC'):
            if self.d.read(file) != self.name: continue
            self.d.log('USB came back slowly, plugging in anew')
            self.d.write(file, '\n'); time.sleep(0.4); self.d.write(file, self.name)
            self.again += 1
            return True
        return False

    def run(self):
        with open(self.folder + '/state') as f:
            changes = select.poll(); changes.register(f, select.POLLPRI | select.POLLERR)
            while True:
                try: f.seek(0); f.read(); self.look()
                except OSError as e: self.d.log('USB:', e)
                changes.poll(60000)

    def op_usb_about(self, a, done, failed):
        done({'speed': self.d.read(self.folder + '/current_speed'), 'state': self.d.read(self.folder + '/state'), 'again': self.again})


start = Usb
