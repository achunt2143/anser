import { view } from '@duyojs/duyo';

import type { Account } from '../engine.js';
import { shutOut } from '../mail.js';
import { troubleText } from '../model.js';
import spec from './Password.view.json';
import type { CodeBehind } from './Password.view.gen.js';

/** Another password for an account: because the user wants to, or because the server no longer takes the old one. */
export default view(spec, {
  create() {
    this.inherited();
    const account = this.account as unknown as Account;
    this.$.user.setValue(account.username);
    if (!this.problem) return;
    const what = this.side === 'outgoing' ? 'sending mail (SMTP)' : 'your mail';
    this.$.wrong.setContent(`${account.name}: the server for ${what} did not let this phone in. ${troubleText(this.problem)}`);
    this.$.wrong.setShowing(true);
    // With these it is not the password; what helps is to have it tried once more.
    if (this.problem.endsWith('-disabled')) this.$.save.setContent('Try again');
    this.typed();
  },
  typed() {
    this.$.save.setDisabled(!this.$.password.value && !this.problem.endsWith('-disabled'));
    return true;
  },
  saveTapped() {
    const account = this.account as unknown as Account;
    const password = this.$.password.value;
    const again = () => account.clearProblems();
    shutOut.delete(account.id);
    if (!password) again();
    else account.modifyAccount(this.side === 'outgoing' ? { outgoingPassword: password } : { password }, again);
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
