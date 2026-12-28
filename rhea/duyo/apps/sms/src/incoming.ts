import { answer, phone, playSound, settings, stayAwake, type Request } from '#kit';
import { nameOf } from '#kit/contacts.js';

import { refreshNames, whose } from '#kit/names.js';
import { deleteMessages, type Message } from './store.js';

/** What a notification of ours knows. The system's Reply and Call use the number. */
export interface Note {
  id: number;
  threadId: number;
  number: string;
}

export const comeToFront = async (): Promise<void> => {
  const self = await answer(phone<{ mozApps: { getSelf(): Request<{ launch(): void } | null> } }>().mozApps.getSelf());
  self?.launch();
};

/** The sound and the shake of a message, for one that needs no notification. */
export async function tellAloud(): Promise<void> {
  const [volume, tone, shake] = [await settings.get('audio.volume.notification', 0), await settings.get<unknown>('notification.ringtone', null), await settings.get('vibration.enabled', false)];
  if (volume && tone) {
    const source = tone instanceof Blob ? URL.createObjectURL(tone) : String(tone);
    const stop = playSound(source, 'notification');
    setTimeout(() => {
      stop();
      if (tone instanceof Blob) URL.revokeObjectURL(source);
    }, 2000);
  }
  if (shake) navigator.vibrate?.([200, 200, 200, 200]);
}

interface Incoming {
  /** Whether the user is looking at this conversation. */
  inSight: (threadId: number) => boolean;
  /** A message that shows itself and is not kept. */
  flash: (message: Message) => void;
  open: (note: Note) => void;
}

/** A message came: a notification, unless it is seen as it is. The phone stays awake until that is done. */
export async function messageCame(message: Message, { inSight, flash, open }: Incoming): Promise<void> {
  const sleep = stayAwake('cpu', 30_000);
  try {
    if (message.messageClass === 'class-0') {
      await deleteMessages([message.id]);
      await comeToFront();
      flash(message);
      return await tellAloud();
    }
    if (inSight(message.threadId)) return await tellAloud();
    await refreshNames();
    const from = whose(message.sender);
    const data: Note = { id: message.id, threadId: message.threadId, number: message.sender };
    const note = new Notification(from ? nameOf(from.contact) : message.sender, { body: message.body, tag: tagFor(message.threadId), data, icon: '/rhea/skin/icons/sms.svg' });
    note.addEventListener('click', () => {
      void comeToFront();
      open(data);
    });
  } finally {
    sleep();
  }
}

const tagFor = (threadId: number): string => `threadId:${threadId}`;

/** A conversation that is read needs no notification any more. */
export async function closeNotes(threadId: number): Promise<void> {
  const notes = await (Notification as unknown as { get?: (filter: object) => Promise<Notification[]> }).get?.({ tag: tagFor(threadId) }).catch(() => []);
  for (const note of notes ?? []) note.close();
}
