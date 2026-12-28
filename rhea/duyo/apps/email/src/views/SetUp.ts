import type { Stack } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import type { Account, Config } from '../engine.js';
import { join, Trouble, type Who } from '../joining.js';
import { isAddress, isGoogle, isMicrosoft, troubleText } from '../model.js';
import './Manual.js';
import './Welcome.js';
import spec from './SetUp.view.json';
import type { CodeBehind } from './SetUp.view.gen.js';

/** A new account: most of what is needed to reach it is known by its address. */
export default view(spec, {
  create() {
    this.inherited();
    // With no account there is nothing to go back to.
    if (this.first) this.$.head.setAction('');
    this.typed();
  },
  who(): Who {
    return { name: this.$.name.value.trim(), address: this.$.address.value.trim(), password: this.$.password.value };
  },
  typed() {
    const { name, address, password } = this.who();
    const known = !!name && isAddress(address);
    this.$.next.setDisabled(!!this.trying || !known || !password);
    this.$.manual.setDisabled(!!this.trying || !known);
    this.$.hint.setContent(
      isGoogle(address)
        ? 'Google does not take your usual password here. It wants one made for this one app, on your Google account’s security page. IMAP has to be on.'
        : isMicrosoft(address)
          ? troubleText('microsoft')
          : 'The password is kept on this phone and sent only to your mail server.',
    );
    return true;
  },
  warn(words: string) {
    this.$.wrong.setContent(words);
    this.$.wrong.setShowing(!!words);
  },
  nextTapped() {
    void this.attempt(this.who(), null);
    return true;
  },
  /** Answers what went wrong, or nothing. */
  async attempt(who: Who, config: Config | null): Promise<string> {
    this.warn('');
    this.trying = true;
    this.typed();
    this.$.busy.setShowing(true);
    let words = '';
    try {
      const account = await join(who, config);
      if (this.destroyed) return '';
      const pages = this.$.pages as unknown as Stack;
      pages.push({ kind: 'Mail.Welcome', account, onDone: 'finished' }, this as unknown as Component);
    } catch (error) {
      if (this.destroyed) return '';
      words = error instanceof Trouble ? troubleText(error.error, error.server) : String(error);
      if (!config) this.warn(words);
    }
    this.trying = false;
    this.$.busy.setShowing(false);
    this.typed();
    return words;
  },
  manualTapped() {
    const { address, password } = this.who();
    (this.$.pages as unknown as Stack).push({ kind: 'Mail.Manual', address, password, attempt: (config: Config, secrets: Pick<Who, 'password' | 'outgoing'>) => this.attempt({ ...this.who(), ...secrets }, config), onClosed: 'pageClosed' }, this as unknown as Component);
    return true;
  },
  pageClosed(sender: Component) {
    (this.$.pages as unknown as Stack).pop(sender);
    return true;
  },
  finished(_sender: Component, event: Record<string, unknown>) {
    this.doDone({ value: event['value'] as Account });
    return true;
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
