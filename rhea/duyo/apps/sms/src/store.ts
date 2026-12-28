import { answer, phone, settings, type Request } from '#kit';

/** The phone's text messages (`navigator.mozMobileMessage`). Picture messages (MMS) are not connected in Anser. */
export interface Message {
  id: number;
  threadId: number;
  type: 'sms' | 'mms';
  delivery: 'received' | 'sending' | 'sent' | 'error';
  deliveryStatus: string;
  sender: string;
  receiver: string;
  body: string;
  messageClass: string;
  /** In ms, as all times here; 0 where there is none. */
  timestamp: number;
  sentTimestamp: number;
  deliveryTimestamp: number;
  read: boolean;
}

export interface Thread {
  id: number;
  body: string;
  unreadCount: number;
  participants: string[];
  timestamp: number;
}

interface Cursor<T> {
  result: T | null;
  error: Error | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
  continue(): void;
}

interface Manager extends EventTarget {
  getThreads(): Cursor<Thread>;
  getMessages(filter: object, reverse: boolean): Cursor<Message>;
  getMessage(id: number): Request<Message>;
  send(to: string, text: string): Request<Message>;
  delete(ids: number[]): Request<boolean[]>;
  markMessageRead(id: number, read: boolean): Request<boolean>;
  getSegmentInfoForText(text: string): Request<{ segments: number; charsAvailableInLastSegment: number }>;
}

const manager = (): Manager => phone<{ mozMobileMessage: Manager }>().mozMobileMessage;

const all = <T>(cursor: Cursor<T>): Promise<T[]> =>
  new Promise((resolve, reject) => {
    const list: T[] = [];
    cursor.onsuccess = () => {
      if (cursor.result === null || cursor.result === undefined) return resolve(list);
      list.push(cursor.result);
      cursor.continue();
    };
    cursor.onerror = () => reject(cursor.error ?? new Error('Messages cannot be read'));
  });

/** The latest first. */
export const allThreads = async (): Promise<Thread[]> => (await all(manager().getThreads())).sort((a, b) => b.timestamp - a.timestamp);
/** The oldest first. */
export const messagesOf = (threadId: number): Promise<Message[]> => all(manager().getMessages({ threadId }, false));
export const messageById = (id: number): Promise<Message> => answer(manager().getMessage(id)).then((message) => message);
export const deleteMessages = (ids: number[]): Promise<void> => (ids.length ? answer(manager().delete(ids)).then(() => {}) : Promise.resolve());
export const segmentsOf = (text: string) => answer(manager().getSegmentInfoForText(text));

/** Sends to one number. It fails with the reason once the network has said no; the message is kept then, too. */
export const send = (to: string, text: string): Promise<Message> => answer(manager().send(to, text)).then((message) => (void soundOfSending(), message));

/** One hears that a message has left, unless Settings says otherwise. */
async function soundOfSending(): Promise<void> {
  if (!(await settings.get('message.sent-sound.enabled', true))) return;
  const sound = Object.assign(new Audio('/sounds/firefox_msg_sent.opus'), { mozAudioChannelType: 'notification' });
  await sound.play().catch(() => {});
}

export const markRead = async (messages: Message[], read = true): Promise<void> => {
  for (const { id } of messages) await answer(manager().markMessageRead(id, read));
};

/** For a whole conversation: opened, it is read; to come back to it, its last message is unread. */
export const markThread = async (threadId: number, read: boolean): Promise<void> => {
  const received = (await messagesOf(threadId)).filter(({ delivery }) => delivery === 'received');
  await markRead(read ? received.filter((one) => !one.read) : received.slice(-1), read);
};

const EVENTS = ['received', 'sending', 'sent', 'failed', 'deliverysuccess', 'deliveryerror', 'deleted'];

/** Tells of every message that comes, goes or changes. `message` is missing for those that were deleted. */
export function onMessages(heard: (what: string, message?: Message) => void): () => void {
  const listener = (event: Event) => heard(event.type, (event as Event & { message?: Message }).message);
  for (const type of EVENTS) manager().addEventListener(type, listener);
  return () => EVENTS.forEach((type) => manager().removeEventListener(type, listener));
}

/** What to say about a message that was not sent. */
export function whyNot(error: unknown): { title: string; content: string } {
  const why = String((error as Error)?.message || (error as Error)?.name || error);
  const said: Record<string, [string, string]> = {
    NoSimCardError: ['Missing SIM card', 'Insert a valid SIM card to continue.'],
    RadioDisabledError: ['Airplane mode activated', 'Turn off airplane mode to send messages.'],
    NoSignalError: ['No network coverage', 'Make sure you have a mobile signal and try again.'],
    InvalidAddressError: ['Invalid number', 'Make sure the mobile number you’re sending to is valid.'],
    FdnCheckError: ['FDN active', 'Fixed dialing is on. Only numbers on the SIM card’s list can get messages.'],
  };
  const [title, content] = said[why] ?? ['Message not sent', 'There was a problem sending the message. Please try again.'];
  return { title, content };
}
