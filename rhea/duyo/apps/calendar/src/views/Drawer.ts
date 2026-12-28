import { dataOf } from '#kit';
import { view, type Component, type ComponentDefinition } from '@duyojs/duyo';

import { LOCAL, TROUBLES, type Calendar } from '../model.js';
import * as store from '../store.js';
import { remoteAccounts, sync } from '../sync.js';
import spec from './Drawer.view.json';
import type { CodeBehind } from './Drawer.view.gen.js';

/** The calendars, each with its colour, to be shown or not. */
export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(store.onChange(() => this.draw()));
    void store.load().then(() => this.draw());
  },
  draw() {
    if (this.destroyed) return;
    const accounts = store.accounts();
    const several = accounts.length > 1;
    const rows = accounts.flatMap((account): ComponentDefinition[] => [
      ...(several ? [{ kind: 'rhea.Subheader', content: account.id === LOCAL ? 'On this phone' : account.user }] : []),
      ...store
        .calendars()
        .filter(({ accountId }) => accountId === account.id)
        .map((calendar) => ({ kind: 'Kit.Checkbox', classes: 'calendar-choice', content: calendar.name, checked: calendar.shown, data: calendar.id, style: `--colour: ${calendar.colour}`, onChange: 'shownChanged' })),
    ]);
    // Only when something in it is another: a finger may be on it.
    const text = JSON.stringify(rows);
    if (text !== this.drawn) {
      this.drawn = text;
      this.$.list.destroyComponents();
      this.$.list.createComponents(rows, { owner: this as unknown as Component });
    }
    this.$.sync.setShowing(several);
  },
  shownChanged(sender: Component) {
    const calendar = store.calendar(dataOf<string>(sender)) as Calendar;
    void store.change({ calendars: { save: [{ ...calendar, shown: sender['checked'] as boolean }] } });
    return true;
  },
  async syncTapped() {
    if (this.running) return;
    this.running = true;
    this.$.busy.setShowing(true);
    this.$.sync.setDisabled(true);
    const wrong = navigator.onLine ? await sync() : 'offline';
    this.running = false;
    if (this.destroyed) return;
    this.$.busy.setShowing(false);
    this.$.sync.setDisabled(false);
    const account = remoteAccounts().find(({ error }) => error);
    this.doSaid({ value: wrong ? `${account ? `${account.user}: ` : ''}${TROUBLES[wrong]}` : 'The calendars are up to date.' });
  },
  settingsTapped() {
    this.doSettings({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
