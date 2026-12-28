import { dataOf, type Stack } from '#kit';
import { view, type Component, type ComponentDefinition } from '@duyojs/duyo';

import { NONE, reminderChoices, TROUBLES, type Account } from '../model.js';
import { planSync } from '../reminders.js';
import * as store from '../store.js';
import { remoteAccounts } from '../sync.js';
import './Account.js';
import spec from './Settings.view.json';
import type { CodeBehind } from './Settings.view.gen.js';

const EVERY = [
  { value: 15, label: 'Every 15 minutes' },
  { value: 30, label: 'Every 30 minutes' },
  { value: 60, label: 'Every hour' },
  { value: NONE, label: 'Manually' },
];
const chosen = (value: unknown): number | null => (value === NONE ? null : (value as number));

export default view(spec, {
  create() {
    this.inherited();
    const { every, timed, wholeDay } = store.wished();
    this.$.every.setOptions(EVERY);
    this.$.every.setValue(every ?? NONE);
    this.$.timed.setOptions(reminderChoices(false, timed));
    this.$.timed.setValue(timed ?? NONE);
    this.$.wholeDay.setOptions(reminderChoices(true, wholeDay));
    this.$.wholeDay.setValue(wholeDay ?? NONE);
    this.onDestroy(store.onChange(() => this.draw()));
    this.draw();
  },
  draw() {
    if (this.destroyed) return;
    const accounts = remoteAccounts();
    this.$.every.setShowing(accounts.length > 0);
    this.$.accounts.destroyComponents();
    this.$.accounts.createComponents(
      accounts.map((account): ComponentDefinition => ({ kind: 'Kit.Item', content: account.user, detail: account.error ? TROUBLES[account.error] : new URL(account.url).host, icon: account.error ? 'alert' : undefined, chevron: true, data: account.id, ontap: 'accountTapped' })),
      { owner: this as unknown as Component },
    );
  },
  accountTapped(sender: Component) {
    this.open({ account: store.account(dataOf<string>(sender)) });
    return true;
  },
  addTapped() {
    this.$.which.setOpen(true);
    return true;
  },
  whichChosen(_sender, event) {
    this.open({ preset: event['value'] as Account['kind'] });
    return true;
  },
  open(what: { account?: Account; preset?: Account['kind'] }) {
    const page = (this.$.pages as unknown as Stack).push({ kind: 'Calendar.Account', ...what, onDone: 'accountDone' }, this as unknown as Component);
    this.page = page;
  },
  accountDone(_sender: Component, event: Record<string, unknown>) {
    (this.$.pages as unknown as Stack).pop(this.page as Component);
    if (event['value']) this.doSaid({ value: event['value'] });
    return true;
  },
  everyChosen() {
    void store.wish({ every: chosen(this.$.every.value) }).then(() => planSync(true));
    return true;
  },
  timedChosen() {
    void store.wish({ timed: chosen(this.$.timed.value) });
    return true;
  },
  wholeDayChosen() {
    void store.wish({ wholeDay: chosen(this.$.wholeDay.value) });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
