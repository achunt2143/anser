import { answer, phone, settings } from '#kit';
import { view } from '@duyojs/duyo';

import { cardReady, connection } from '#kit/mobile.js';
import spec from './Calls.view.json';
import type { CodeBehind } from './Calls.view.gen.js';

const MAILBOX = 'ril.iccInfo.mbdn';

export default view(spec, {
  async create() {
    this.inherited();
    this.onDestroy(settings.watch<string | string[]>(MAILBOX, '', (number) => this.mailboxIs([number].flat()[0] ?? '')));
    this.$.divert.setDisabled(!cardReady());
    this.$.bar.setDisabled(!cardReady());
    if (!cardReady()) return;
    // The network is asked for each of them, and does not like two questions at once.
    const waiting = await answer(connection()!.getCallWaitingOption()).catch(() => null);
    if (this.destroyed) return;
    if (waiting !== null) {
      this.$.waiting.setValue(!!waiting);
      this.$.waiting.setDisabled(false);
    }
    const line = await answer(connection()!.getCallingLineIdRestriction()).catch(() => null);
    if (this.destroyed || !line) return;
    this.$.hide.setValue(line.n);
    this.$.hide.setDisabled(line.m === 0 || line.m === 1);
  },
  /** One's own number wins over the one the card or the network names. */
  mailboxIs(own: string) {
    this.mailbox = own || (phone<{ mozVoicemail?: { getNumber(): string } }>().mozVoicemail?.getNumber() ?? '');
    this.$.voicemail.setDetail((this.mailbox as string) || 'Not set');
  },
  voicemailTapped() {
    this.$.number.setValue(this.mailbox as string);
    this.$.mailbox.setOpen(true);
    return true;
  },
  mailboxConfirmed() {
    this.$.mailbox.setOpen(false);
    void settings.set({ [MAILBOX]: [this.$.number.value.trim()] });
    return true;
  },
  async waitingChanged() {
    const on = this.$.waiting.value;
    this.$.waiting.setDisabled(true);
    try {
      await answer(connection()!.setCallWaitingOption(on));
    } catch {
      this.$.waiting.setValue(!on);
      this.$.toast.say('The network did not take the change. Try again.');
    }
    this.$.waiting.setDisabled(false);
  },
  async hideChosen() {
    const mode = this.$.hide.value as number;
    try {
      await answer(connection()!.setCallingLineIdRestriction(mode));
      await settings.set({ 'ril.clirMode': mode });
    } catch {
      this.$.hide.setValue((await answer(connection()!.getCallingLineIdRestriction()).catch(() => ({ n: 0 }))).n);
      this.$.toast.say('The network did not take the change. Try again.');
    }
  },
  divertTapped() {
    this.doPage({ page: 'Diverts' });
    return true;
  },
  barTapped() {
    this.doPage({ page: 'Bars' });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
