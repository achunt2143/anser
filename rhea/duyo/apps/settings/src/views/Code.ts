import { dataOf } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { isCode, setCode } from '../passcode.js';
import spec from './Code.view.json';
import type { CodeBehind } from './Code.view.gen.js';

const LENGTH = 4;
/** `check`: the code as it is. `new`: another one, twice. `change`: first the one, then the other. */
type Step = 'check' | 'new' | 'again';
const PROMPTS: Record<Step, string> = { check: 'Enter passcode', new: 'New passcode', again: 'Confirm Passcode' };

/** Asks for the passcode, or for a new one, and says with `onDone` that it is right or kept. */
export default view(spec, {
  create() {
    this.inherited();
    this.step(this.purpose === 'new' ? 'new' : 'check');
    const typed = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) this.typed(event.key);
      else if (event.key === 'Backspace') this.backTapped();
    };
    window.addEventListener('keydown', typed);
    this.onDestroy(() => window.removeEventListener('keydown', typed));
  },
  step(step: Step, trouble = '') {
    this.at = step;
    this.code = '';
    this.$.prompt.setContent(PROMPTS[step]);
    this.$.trouble.setContent(trouble);
    this.dots();
  },
  dots() {
    this.$.dots.children.forEach((dot, at) => dot.addRemoveClass('settings-dot-full', at < (this.code as string).length));
    this.$.dots.children.forEach((dot) => dot.addClass('settings-dot'));
  },
  digitTapped(sender: Component) {
    this.typed(dataOf<string>(sender));
    return true;
  },
  typed(digit: string) {
    if ((this.code as string).length >= LENGTH) return;
    this.code += digit;
    this.$.trouble.setContent('');
    this.dots();
    if ((this.code as string).length === LENGTH) void this.full(this.code as string);
  },
  backTapped() {
    if ((this.code as string).length < LENGTH) this.code = (this.code as string).slice(0, -1);
    this.dots();
    return true;
  },
  async full(code: string) {
    if (this.at === 'check') {
      const right = await isCode(code).catch(() => false);
      if (this.destroyed) return;
      if (!right) this.step('check', 'Passcode is incorrect');
      else if (this.purpose === 'change') this.step('new');
      else this.done();
    } else if (this.at === 'new') {
      this.first = code;
      this.step('again');
    } else if (code !== this.first) this.step('new', 'Passcode doesn’t match. Try again.');
    else {
      await setCode(code);
      if (!this.destroyed) this.done();
    }
  },
  done() {
    this.doDone({});
    this.doClosed({});
  },
} satisfies CodeBehind & Record<string, unknown>);
