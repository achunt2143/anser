import type { Stack } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import type { Account, Server } from '../engine.js';
import { allAccounts, isDefault, shown, show } from '../mail.js';
import { RANGES } from '../model.js';
import './Password.js';
import spec from './Account.view.json';
import type { CodeBehind } from './Account.view.gen.js';
import './Wishes.js';

const NAMES: Record<Server['type'], string> = { imap: 'IMAP', pop3: 'POP3', smtp: 'SMTP', activesync: 'ActiveSync' };
const serverText = ({ connInfo: { hostname, server, port, crypto } }: Server): string =>
  server ?? `${hostname}, port ${port}, ${crypto === 'plain' || crypto === false ? 'not encrypted' : crypto === 'starttls' ? 'STARTTLS' : 'TLS'}`;

/** One account and what is wished for it. */
export default view(spec, {
  create() {
    this.inherited();
    const account = this.of();
    const [identity] = account.identities;
    this.$.head.setContent(account.name);
    this.$.name.setValue(identity!.name ?? '');
    // Another one can be made the first; this one cannot be made none.
    this.$.default.setShowing(allAccounts().length > 1);
    this.$.default.setValue(isDefault(account));
    this.$.default.setDisabled(isDefault(account));
    this.$.wishes.setAccount(account);
    this.$.range.setShowing(account.type === 'activesync');
    this.$.range.setOptions(RANGES);
    this.$.range.setValue(account.syncRange as never);
    this.$.signs.setValue(!!identity!.signatureEnabled);
    this.$.signature.setValue(identity!.signature ?? '');
    this.$.signature.setShowing(!!identity!.signatureEnabled);
    this.$.password.set('detail', `For ${account.username}`);
    this.$.servers.createComponents(
      account.servers.map((server: Server) => ({ kind: 'rhea.Item', content: NAMES[server.type], detail: serverText(server) })),
      { owner: this as unknown as Component },
    );
  },
  of(): Account {
    return this.account as unknown as Account;
  },
  nameChanged() {
    const name = this.$.name.value.trim();
    if (name) this.of().identities[0]!.modifyIdentity({ name });
    return true;
  },
  defaultChanged() {
    this.$.default.setDisabled(true);
    this.of().modifyAccount({ setAsDefault: true });
    return true;
  },
  rangeChosen() {
    this.of().modifyAccount({ syncRange: this.$.range.value as unknown as string });
    return true;
  },
  signsChanged() {
    this.of().identities[0]!.modifyIdentity({ signatureEnabled: this.$.signs.value });
    this.$.signature.setShowing(this.$.signs.value);
    return true;
  },
  signatureChanged() {
    this.of().identities[0]!.modifyIdentity({ signature: this.$.signature.value });
    return true;
  },
  passwordTapped() {
    (this.$.pages as unknown as Stack).push({ kind: 'Mail.Password', account: this.account }, this as unknown as Component);
    return true;
  },
  removeTapped() {
    this.$.ask.setContent(`Delete ${this.of().name} from this phone? Mail on the server stays there. Drafts on this phone are lost.`);
    this.$.ask.setOpen(true);
    return true;
  },
  async removeConfirmed() {
    const account = this.of();
    this.$.ask.setOpen(false);
    // Nothing may look at its mail while it goes.
    const other = allAccounts().find((one) => one !== account) ?? null;
    if (shown() === account && other) await show(other);
    account.deleteAccount();
    if (!this.destroyed) this.doClosed({});
  },
} satisfies CodeBehind & Record<string, unknown>);
