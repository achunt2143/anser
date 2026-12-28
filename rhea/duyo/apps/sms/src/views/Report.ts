import { dayText, timeText } from '#kit';
import { nameOf } from '#kit/contacts.js';
import { view } from '@duyojs/duyo';

import { whose } from '#kit/names.js';
import type { Message } from '../store.js';
import spec from './Report.view.json';
import type { CodeBehind } from './Report.view.gen.js';

const when = (time: number) => `${dayText(new Date(time))}, ${timeText(new Date(time))}`;
const STATES = { sending: 'Sending…', sent: 'Sent', error: 'Message could not be sent', received: 'Received' };

/** What is known about one message. */
export default view(spec, {
  create() {
    this.inherited();
    const message = this.message as Message;
    const received = message.delivery === 'received';
    const number = received ? message.sender : message.receiver;
    const person = whose(number);
    const line = (heading: string, content: string, detail = '') => [{ kind: 'rhea.Subheader', content: heading }, { kind: 'rhea.Item', content, detail }];
    this.$.page.createComponents([
      ...line('Type', 'Text Message (SMS)'),
      ...line(received ? 'From' : 'To', person ? nameOf(person.contact) : number, person ? number : ''),
      ...line('Status', message.delivery === 'sent' && message.deliveryStatus === 'success' ? 'Delivered' : STATES[message.delivery]),
      ...(message.sentTimestamp && message.delivery !== 'error' ? line('Sent', when(message.sentTimestamp)) : []),
      ...(received ? line('Received', when(message.timestamp)) : message.deliveryTimestamp ? line('Delivered', when(message.deliveryTimestamp)) : []),
    ]);
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
