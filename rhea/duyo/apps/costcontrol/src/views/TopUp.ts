import { view } from '@duyojs/duyo';

import { inspectSim, requestTopUpCode } from '../service.js';
import spec from './TopUp.view.json';
import type { CodeBehind } from './TopUp.view.gen.js';

const ERROR_TEXT: Record<string, string> = {
  incorrect_code: 'Make sure the code is correct and try again.',
  airplane_mode: 'Turn off airplane mode to update your balance or top up.',
  no_coverage: 'You need phone coverage to update your balance or top up.',
  non_free_in_roaming: 'Roaming: automatic top-up is off.',
  no_service: 'There was a problem sending the code. Please, try again.',
  request_fail: 'There was a problem sending the code. Please, try again.',
};

export default view(spec, {
  create() {
    this.inherited();
    const initial = this['initialError'] as string;
    if (initial && ERROR_TEXT[initial]) {
      this.$.error.setContent(ERROR_TEXT[initial]!);
      this.$.error.setOpen(true);
    }
  },
  codeTyped() {
    const code = this.$.code.getValue().trim();
    this.$.error.setOpen(false);
    this.$.send.setDisabled(code.length === 0);
    return true;
  },
  async sendTapped() {
    const code = this.$.code.getValue().trim();
    if (!code) return true;
    this.$.send.setDisabled(true);
    this.$.error.setOpen(false);
    this.$.sending.setShowing(true);
    const sim = await inspectSim();
    const outcome = await requestTopUpCode(sim, code);
    if (this.destroyed) return true;
    this.$.sending.setShowing(false);
    if (outcome.status === 'error') {
      this.$.send.setDisabled(false);
      this.$.error.setContent(ERROR_TEXT[outcome.details] ?? ERROR_TEXT['request_fail']!);
      this.$.error.setOpen(true);
      return true;
    }
    this.doSent({});
    this.doClosed({});
    return true;
  },
  backTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
