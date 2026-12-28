import { dataOf, type Stack } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { account, allAccounts, isDefault, onMail } from '../mail.js';
import { KINDS } from '../model.js';
import './Account.js';
import spec from './Settings.view.json';
import type { CodeBehind } from './Settings.view.gen.js';

/** The accounts. */
export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(onMail(() => this.draw()));
    this.draw();
  },
  draw() {
    if (this.destroyed) return;
    const accounts = allAccounts();
    const rows = accounts.map((one) => ({ kind: 'Kit.Item', content: one.name, detail: `${KINDS[one.type]}${accounts.length > 1 && isDefault(one) ? ', used for new mail' : ''}`, chevron: true, data: one.id, ontap: 'accountTapped' }));
    const text = JSON.stringify(rows);
    if (text === this.drawn) return;
    this.drawn = text;
    this.$.accounts.destroyComponents();
    this.$.accounts.createComponents(rows, { owner: this as unknown as Component });
  },
  accountTapped(sender: Component) {
    (this.$.pages as unknown as Stack).push({ kind: 'Mail.Account', account: account(dataOf<string>(sender)) }, this as unknown as Component);
    return true;
  },
  addTapped() {
    this.doAdd({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
