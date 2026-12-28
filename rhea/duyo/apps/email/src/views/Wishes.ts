import { view } from '@duyojs/duyo';

import type { Account } from '../engine.js';
import { EVERY } from '../model.js';
import spec from './Wishes.view.json';
import type { CodeBehind } from './Wishes.view.gen.js';

/** How often an account is looked at, and what is heard of it. */
export default view(spec, {
  create() {
    this.inherited();
    this.$.every.setOptions(EVERY);
    this.accountChanged();
  },
  accountChanged() {
    const account = this.account as Account | null;
    if (!account || !this.$.every) return;
    this.$.every.setValue(account.syncInterval);
    this.$.notify.setValue(account.notifyOnNew);
    this.$.notify.setDisabled(!account.syncInterval);
    this.$.sound.setValue(account.playSoundOnSend);
  },
  everyChosen() {
    const syncInterval = this.$.every.value as unknown as number;
    (this.account as unknown as Account).modifyAccount({ syncInterval });
    this.$.notify.setDisabled(!syncInterval);
    return true;
  },
  notifyChanged() {
    (this.account as unknown as Account).modifyAccount({ notifyOnNew: this.$.notify.value });
    return true;
  },
  soundChanged() {
    (this.account as unknown as Account).modifyAccount({ playSoundOnSend: this.$.sound.value });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
