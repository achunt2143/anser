import { answer } from '#kit';
import { card, cardLock, type PinTrouble } from '#kit/mobile.js';
import { view } from '@duyojs/duyo';

import spec from './Code.view.json';
import type { CodeBehind } from './Code.view.gen.js';

const ABOUT_PUK = 'You must enter the Personal Unlocking Key (PUK) Code for the SIM card. Refer to your SIM card documentation or contact your carrier for more information.';
const digits = (text: string, least: number, most: number) => /^\d+$/.test(text) && text.length >= least && text.length <= most;
const triesText = (count: number) => (count === 1 ? 'Last try.' : `${count} tries left.`);

/** What a wrong code leads to, and how close it is. */
function warning(type: string, name: string, left: number | undefined): string {
  const wrong = type === 'pin' || type === 'puk' ? `The ${name} was incorrect.` : `The ${name} code is incorrect.`;
  if (!left) return wrong;
  const tries = left === 1 ? 'one try' : `${left} tries`;
  if (type === 'pin') return `${wrong} ${left === 1 ? 'This is your last chance to enter the correct PIN. Otherwise, you must enter the PUK code to use this SIM card.' : `You have ${tries} left to enter the correct code before locking the SIM card.`}`;
  if (type === 'puk') return `${wrong} ${left === 1 ? 'This is your last chance to enter the correct PUK code. Your SIM card will be permanently unusable if you enter in the wrong PUK code.' : `You have ${tries} left to enter the correct code before this SIM card will be permanently unusable.`}`;
  return `${wrong} You have ${tries} left to enter the correct code. Refer to your device documentation or contact your carrier for more information.`;
}

/** The code the SIM card asks for. `unlock()` tries what was typed, and `onUnlocked` says which one was right. */
export default view(
  { ...spec, published: { title: '' } },
  {
    create() {
      this.inherited();
      this.ask();
    },
    ask(trouble = '') {
      const lock = (this.lock = cardLock() ?? this.lock ?? { type: 'pin', name: 'PIN' }) as { type: string; name: string };
      const puk = lock.type === 'puk';
      this.set('title', `Enter ${lock.name} code`);
      this.$.trouble.setContent(trouble);
      this.$.trouble.setShowing(!!trouble);
      this.$.about.setContent(puk ? ABOUT_PUK : '');
      this.$.about.setShowing(puk && !trouble);
      this.$.code.setLabel(puk ? 'PUK code' : `Type your ${lock.name} code`);
      this.$.code.setValue('');
      this.$.next.setShowing(puk);
      this.$.again.setShowing(puk);
      this.$.tries.setContent('');
      void answer(card()!.getCardLockRetryCount(lock.type)).then(({ retryCount }) => !this.destroyed && this.$.tries.setContent(retryCount ? triesText(retryCount) : ''), () => {});
    },
    say(trouble: string) {
      this.$.trouble.setContent(trouble);
      this.$.trouble.setShowing(true);
    },
    typed() {
      this.$.trouble.setShowing(false);
      return true;
    },
    async unlock() {
      const { type, name } = this.lock as { type: string; name: string };
      const value = this.$.code.value;
      const newPin = this.$.next.value;
      if (type === 'pin' && !digits(value, 4, 8)) return this.say('PIN must have between 4 and 8 characters.');
      if (type === 'puk') {
        if (!digits(value, 8, 8)) return this.say('PUK code must have exactly 8 characters.');
        if (!digits(newPin, 4, 8)) return this.say('PIN must have between 4 and 8 characters.');
        if (newPin !== this.$.again.value) return this.say('PINs don’t match');
      } else if (type !== 'pin' && (value.length < 8 || value.length > 16)) return this.say(`${name} must have between 8 and 16 characters.`);
      if (this.trying) return;
      this.trying = true;
      try {
        await answer(card()!.unlockCardLock({ lockType: type, ...(type === 'puk' ? { puk: value, newPin } : { pin: value }) }));
        if (!this.destroyed) (this as unknown as { doUnlocked(event: object): void }).doUnlocked({ value: type });
      } catch (error) {
        const { retryCount } = error as PinTrouble;
        if (this.destroyed) return;
        // Out of tries: from now on the card wants its PUK.
        if (type === 'pin' && retryCount === 0) this.lock = { type: 'puk', name: 'PUK' };
        this.ask(warning(type, name, retryCount));
      } finally {
        this.trying = false;
      }
    },
  } satisfies CodeBehind & Record<string, unknown>,
);
