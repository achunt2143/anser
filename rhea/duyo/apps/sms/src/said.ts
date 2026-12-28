import { dayText, timeText } from '#kit';
import type { Said } from '@duyojs/rhea/talk';

import { partsOf } from './links.js';
import type { Message } from './store.js';

/** Turns a text message into a bubble for `rhea.Conversation`. */
export function saidOf(message: Message): Said {
  const mine = message.delivery !== 'received';
  const at = new Date(message.timestamp);
  const state: Said['state'] =
    message.delivery === 'sending'
      ? 'sending'
      : message.delivery === 'error'
        ? 'failed'
        : message.deliveryStatus === 'success' && mine
          ? 'received'
          : '';
  return {
    id: message.id,
    parts: partsOf(message.body),
    mine,
    day: dayText(at),
    time: timeText(at),
    state,
  };
}
