import { adapter, turnOn, type Device } from '#kit/bluetooth.js';
import { answer, onActivity, phone, storage, type Activity, type Request } from '#kit';
import { view } from '@duyojs/duyo';

import './Devices.js';
import spec from './Transfer.view.json';
import type { CodeBehind } from './Transfer.view.gen.js';

type Asked = Activity<{ blobs?: Blob[]; filepaths?: Array<string | null> }>;
interface Self {
  connect?(keyword: string): Promise<Array<{ postMessage(message: unknown): void }>>;
}

/** The system shows how far the files are: it has to know how many there will be. */
async function announce(numberOfFiles: number): Promise<void> {
  const self = await answer(phone<{ mozApps: { getSelf(): Request<Self | null> } }>().mozApps.getSelf());
  for (const port of (await self?.connect?.('bluetoothTransfercomms')) ?? []) port.postMessage({ numberOfFiles, numSuccessful: 0, numUnsuccessful: 0 });
}

/** transfer.html: another app wants to send files; the user says where to. */
export default view(spec, {
  create() {
    this.inherited();
    const mine = adapter();
    const heard = () => this.show();
    mine?.addEventListener('attributechanged', heard);
    this.onDestroy(() => mine?.removeEventListener('attributechanged', heard));
    onActivity<Asked['source']['data']>((activity) => {
      this.activity = activity;
      if (mine && activity.source.data.blobs?.length) this.show();
      else this.$.failed.setOpen(true);
    });
  },
  show() {
    if (!this.activity || this.$.failed.open) return;
    const state = adapter()!.state;
    this.$.ask.setOpen(state === 'disabled');
    const on = state === 'enabled';
    if (on === !!this.listed) return; // the list tells of its own search, too
    this.listed = on;
    if (on) this.$.page.createComponent({ kind: 'Bluetooth.Devices', action: '', onPicked: 'picked' }, { owner: this });
    else this.$.page.destroyComponents();
  },
  turnOnConfirmed() {
    this.$.ask.setOpen(false);
    void turnOn(true);
    return true;
  },
  closed() {
    (this.activity as Asked | undefined)?.postError('cancelled');
    return true;
  },
  async picked(_sender: unknown, event: { value?: unknown }) {
    if (this.sending) return;
    this.sending = true;
    const { source, postResult } = this.activity as Asked;
    const blobs = source.data.blobs!;
    const { id } = event.value as Device;
    try {
      await announce(blobs.length).catch(console.error);
      await Promise.all(
        blobs.map(async (blob, index) => {
          // A file has a name to arrive with; a blob gets the one of the file it was read from.
          const path = source.data.filepaths?.[index];
          const file = !(blob as File).name && path ? await answer(storage('sdcard').get(path)).catch(() => blob) : blob;
          await adapter()!.sendFile(id, file);
        }),
      );
      postResult('transferred');
    } catch (error) {
      console.error(error);
      this.sending = false;
      this.$.failed.setOpen(true);
    }
  },
} satisfies CodeBehind & Record<string, unknown>);
