import { pretendPhone } from '#kit/pretend.js';
import { beforeEach, describe, expect, test } from 'vitest';

import { saidOf } from '../said.js';
import type { Message } from '../store.js';

const base = (over: Partial<Message> = {}): Message => ({
  id: 1,
  threadId: 1,
  type: 'sms',
  delivery: 'received',
  deliveryStatus: 'not-applicable',
  sender: '+15550101',
  receiver: '',
  body: 'Hello',
  messageClass: 'normal',
  timestamp: Date.now(),
  sentTimestamp: 0,
  deliveryTimestamp: 0,
  read: true,
  ...over,
});

beforeEach(() => {
  pretendPhone();
});

describe('saidOf', () => {
  test('maps received message with links, day, and time', () => {
    const now = new Date();
    const result = saidOf(base({ id: 7, body: 'Visit example.org', timestamp: now.getTime() }));
    expect(result.id).toBe(7);
    expect(result.mine).toBe(false);
    expect(result.state).toBe('');
    expect(result.day).toBe('Today');
    expect(result.time).toBeTruthy();
    expect(result.parts).toEqual([{ text: 'Visit ' }, { text: 'example.org', link: { kind: 'url', to: 'http://example.org' } }]);
  });

  test('maps outgoing delivery states', () => {
    expect(saidOf(base({ delivery: 'sending' }))).toMatchObject({ mine: true, state: 'sending' });
    expect(saidOf(base({ delivery: 'error' }))).toMatchObject({ mine: true, state: 'failed' });
    expect(saidOf(base({ delivery: 'sent', deliveryStatus: 'success' }))).toMatchObject({ mine: true, state: 'received' });
    expect(saidOf(base({ delivery: 'sent', deliveryStatus: 'pending' }))).toMatchObject({ mine: true, state: '' });
  });

  test('formats yesterday as a day heading', () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    expect(saidOf(base({ timestamp: yesterday.getTime() })).day).toBe('Yesterday');
  });
});
