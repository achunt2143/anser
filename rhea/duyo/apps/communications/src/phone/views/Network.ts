import { view } from '@duyojs/duyo';

import { connection } from '#kit/calls/calling.js';
import { inWords, type Answer } from '../codes.js';
import spec from './Network.view.json';
import type { CodeBehind } from './Network.view.gen.js';

/** A menu of the network's that goes on after an answer. */
export interface Session {
  send(text: string): Promise<unknown>;
  cancel(): Promise<unknown>;
}
export interface Ussd {
  message: string | null;
  session: Session | null;
}

const operator = (): string => {
  const network = connection()?.voice?.network;
  return network?.shortName || network?.longName || '';
};

/** What the network says to a code such as `*100#`, and what the user answers. */
export default view(spec, {
  create() {
    this.inherited();
    this.session = null as Session | null;
  },
  put(title: string, content: string, session: Session | null = null, confirm = 'OK') {
    this.session = session;
    this.$.reply.setValue('');
    this.$.reply.setShowing(!!session);
    this.$.said.set('title', title);
    this.$.said.setContent(content);
    this.$.said.setConfirmLabel(session ? 'Send' : confirm);
    this.$.said.setCancelLabel(session ? 'Cancel' : '');
    this.$.said.setOpen(true);
  },
  /** Waits for what comes of a code. The network may take a minute; closing the dialog does not stop it. */
  async wait(result: Promise<unknown>) {
    this.put(operator() || 'Network services', 'Sending…', null, 'Hide');
    let answer: Answer;
    try {
      answer = (await result) as Answer;
    } catch (error) {
      const { name, message } = (error ?? {}) as { name?: string; message?: string };
      answer = { success: false, statusMessage: (typeof error === 'string' ? error : (message ?? name)) || null };
    }
    if (this.destroyed) return;
    // A menu comes by itself, with a session to answer it.
    if (answer.success && answer.serviceCode === 'scUssd' && !answer.statusMessage) return this.session ? undefined : void this.$.said.setOpen(false);
    const { title, content } = inWords(answer, operator());
    this.put(title, content);
  },
  came({ message, session }: Ussd) {
    this.put(operator() || 'Network services', message ?? 'Session expired', message === null ? null : session);
  },
  answered() {
    const session = this.session as Session | null;
    const text = this.$.reply.value.trim();
    if (session && !text) return true;
    this.session = null;
    if (session) void this.wait(session.send(text).then(() => ({ success: true, serviceCode: 'scUssd' })));
    else this.$.said.setOpen(false);
    return true;
  },
  over() {
    void (this.session as Session | null)?.cancel().catch(() => {});
    this.session = null;
    this.$.said.setOpen(false);
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
