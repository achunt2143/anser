import { view } from '@duyojs/duyo';

import { addressOf } from '../caldav.js';
import type { Account } from '../model.js';
import * as store from '../store.js';
import { connect, isKnown, sync, wordsFor } from '../sync.js';
import spec from './Account.view.json';
import type { CodeBehind } from './Account.view.gen.js';

const YAHOO = 'https://caldav.calendar.yahoo.com/';

/** An account to add, or one that is there, whose password may be another now. */
export default view(spec, {
  create() {
    this.inherited();
    const account = this.account as Account | null;
    const kind = account?.kind ?? this.preset;
    this.kindOf = kind;
    this.$.header.setContent(account ? 'Account' : kind === 'yahoo' ? 'Yahoo' : 'CalDAV');
    this.$.url.setShowing(kind !== 'yahoo');
    this.$.url.setValue(account?.url ?? (kind === 'yahoo' ? YAHOO : ''));
    this.$.user.setValue(account?.user ?? '');
    this.$.password.setValue(account?.password ?? '');
    this.$.hint.setContent(kind === 'yahoo' ? 'Yahoo wants a password made for this one app. It is made on Yahoo’s account security page.' : 'Nextcloud, Fastmail, iCloud and others have such an address in their settings. Some want a password made for this one app.');
    this.$.remove.setShowing(!!account);
    this.typed();
  },
  typed() {
    this.$.save.setDisabled(this.connecting || !this.$.url.value.trim() || !this.$.user.value.trim() || !this.$.password.value);
    return true;
  },
  fail(words: string) {
    this.$.wrong.setContent(words);
    this.$.wrong.setShowing(!!words);
  },
  async saveTapped() {
    const before = (this.account as Account | null) ?? undefined;
    const url = addressOf(this.$.url.value);
    const user = this.$.user.value.trim();
    if (!url) return this.fail('This is no address of a server.');
    if (isKnown(url, user, before?.id)) return this.fail('This account already exists.');
    this.fail('');
    this.connecting = true;
    this.typed();
    this.$.busy.setShowing(true);
    try {
      await connect({ kind: this.kindOf as Account['kind'], url, user, password: this.$.password.value }, before);
      if (this.destroyed) return;
      this.$.busy.setLabel('Fetching the calendars…');
      const wrong = await sync();
      if (!this.destroyed) this.doDone({ value: wrong ? 'The account is there, but not all of its events came.' : 'The calendars are up to date.' });
    } catch (error) {
      if (this.destroyed) return;
      this.fail(wordsFor(error));
      this.connecting = false;
      this.typed();
      this.$.busy.setShowing(false);
    }
  },
  removeTapped() {
    this.$.ask.setOpen(true);
    return true;
  },
  removeConfirmed() {
    void store.removeAccount((this.account as Account).id).then(() => !this.destroyed && this.doDone({ value: '' }));
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
