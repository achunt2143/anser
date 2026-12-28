import { view } from '@duyojs/duyo';

import type { Asking, Method } from '../requests.js';
import spec from './Pair.view.json';
import type { CodeBehind } from './Pair.view.gen.js';

const WHAT: Record<Method, string> = {
  confirmation: ' would like to pair with this phone. To accept, make sure that both devices currently have the following PIN displayed:',
  displaypasskey: ' would like to pair with this phone. To accept, input the passkey and then press Return or Enter on the device.',
  enterpincode: ' would like to pair with this phone. To accept, enter the PIN of the device.',
  consent: ' would like to pair with this phone.',
};

/** onpair.html, over everything: the user agrees to pair, or does not. message.html has the request. */
export default view(spec, {
  create() {
    this.inherited();
    const { method, name, handle } = this.asking();
    this.$.text.setContent(name + WHAT[method as Method]);
    const shows = method === 'confirmation' || method === 'displaypasskey';
    this.$.passkey.setShowing(shows);
    if (shows) this.$.passkey.setContent(String(handle.passkey ?? '').padStart(6, '0'));
    this.$.pin.setShowing(method === 'enterpincode');
    this.pinChanged();
  },
  asking(): Asking {
    return (window.opener as unknown as { asking: Asking }).asking;
  },
  pinChanged() {
    this.$.pair.setDisabled(this.asking().method === 'enterpincode' && !this.$.pin.value);
  },
  async pairTapped() {
    const { method, handle } = this.asking();
    this.$.text.setContent('Waiting for other device…');
    this.$.pair.setDisabled(true);
    this.$.cancel.setDisabled(true);
    // A passkey is typed on the other device: nothing is left to answer here.
    if (method === 'enterpincode') await handle.setPinCode(this.$.pin.value).catch(console.error);
    else if (method !== 'displaypasskey') await handle.accept().catch(console.error);
    window.close();
  },
  async cancelTapped() {
    await this.asking().handle.reject().catch(console.error);
    window.close();
  },
} satisfies CodeBehind & Record<string, unknown>);
