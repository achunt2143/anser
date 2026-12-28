import { view } from '@duyojs/duyo';

import type { Account } from '../engine.js';
import './Wishes.js';
import spec from './Welcome.view.json';
import type { CodeBehind } from './Welcome.view.gen.js';

/** The account is there. What most people want to choose for it comes first. */
export default view(spec, {
  create() {
    this.inherited();
    const account = this.account as unknown as Account;
    this.$.note.setContent(`${account.name} is set up on this phone.`);
    this.$.wishes.setAccount(account);
  },
  goTapped() {
    this.doDone({ value: this.account });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
