import { adapter, type PairingHandle } from '#kit/bluetooth.js';
import { settings } from '#kit/phone.js';

/** What has to be done to pair: compare numbers, type them there or here, or only agree. */
export type Method = 'displaypasskey' | 'enterpincode' | 'confirmation' | 'consent';

export interface Asking {
  method: Method;
  name: string;
  handle: PairingHandle;
}

const EVENTS: Record<string, Method> = { displaypasskeyreq: 'displaypasskey', enterpincodereq: 'enterpincode', pairingconfirmationreq: 'confirmation', pairingconsentreq: 'consent' };

/** Shows every request in a window over everything. While the phone is locked it waits in the tray. */
export async function watchRequests(): Promise<void> {
  const mine = adapter();
  if (!mine?.pairingReqs) return window.close();
  let shown: Window | null = null;
  let waiting: Asking | null = null;
  let note: Notification | null = null;

  const forget = () => {
    waiting = null;
    note?.close();
    note = null;
  };
  const show = (asking: Asking) => {
    forget();
    // The new page reads it from here (views/Pair.ts).
    Object.assign(window, { asking });
    shown = window.open('/onpair.html', '_blank', 'attention');
  };
  const over = () => {
    forget();
    shown?.close();
    window.close();
  };

  for (const [event, method] of Object.entries(EVENTS)) {
    mine.pairingReqs.addEventListener(event, async (heard) => {
      const { deviceName, handle } = heard as unknown as { deviceName: string; handle: PairingHandle };
      const asking = { method, name: deviceName || 'Unknown device', handle };
      if (!(await settings.get('lockscreen.locked', false))) return show(asking);
      forget();
      waiting = asking;
      note = new Notification('Bluetooth pairing request', { body: asking.name, tag: 'pairing-request', icon: '/rhea/skin/icons/settings.svg' });
    });
  }
  settings.watch<boolean>('lockscreen.locked', false, (locked) => {
    if (!locked && waiting) show(waiting);
  });
  mine.addEventListener('pairingaborted', over);
  mine.addEventListener('attributechanged', () => mine.state === 'disabled' && over());
}
