import { view } from '@duyojs/duyo';

import { isDocumentValid, type AuthInfo } from '../auth.js';
import spec from './Pin.view.json';
import type { CodeBehind } from './Pin.view.gen.js';

const HELP_DONE = 'Configuration message received, tap on “Done” to continue.';
const HELP_PIN = 'The PIN code should have been provided to you by whomever sent you the configuration message.';

export default view(spec, {
  create() {
    this.inherited();
    const needsPin = Boolean(this['needsPin']);
    this.$.header.setContent(this['heading'] as string);
    this.$.pin.setShowing(needsPin);
    this.$.done.setDisabled(needsPin);
    this.$.help.setContent(needsPin ? HELP_PIN : HELP_DONE);
  },
  pinTyped() {
    const value = this.$.pin.getValue().trim();
    this.$.error.setOpen(false);
    this.$.help.setShowing(true);
    this.$.done.setDisabled(value.length === 0);
    return true;
  },
  doneTapped() {
    const auth = this['authInfo'] as AuthInfo | null;
    if (auth && !auth.checked) {
      const entered = this.$.pin.getValue().trim();
      if (!entered) {
        this.showWrongPin();
        return true;
      }
      let valid = false;
      try {
        valid = isDocumentValid(entered, auth);
      } catch (error) {
        this.doFatal({ value: error instanceof Error ? error.message : String(error) });
        return true;
      }
      if (!valid) {
        this.showWrongPin();
        return true;
      }
    }
    this.doAccepted({});
    return true;
  },
  showWrongPin() {
    this.$.error.setOpen(true);
    this.$.help.setShowing(false);
  },
  backTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
