import { describe, expect, test } from 'vitest';

import { isAddress, isGoogle, isMicrosoft, peepsIn, piecesOf, readMailto, whenIn } from '../model.js';

const parse = (text: string) => {
  const [, name = '', address = ''] = /^\s*(?:"?([^"<]*?)"?\s*)?<([^>]*)>\s*$/.exec(text) ?? [];
  return address ? { name, address } : text.includes('@') ? { name: '', address: text.trim() } : null;
};

describe('addresses', () => {
  test('several at once, with a comma in a name', () => {
    expect(peepsIn('"King, Ada" <ada@example.org>; alan@example.org, bob', parse)).toEqual([
      { name: 'King, Ada', address: 'ada@example.org' },
      { name: '', address: 'alan@example.org' },
      { name: '', address: 'bob' },
    ]);
  });
  test('which can be one', () => {
    expect(['ada@example.org', 'ada@localhost', 'jürgen@müller.example'].every(isAddress)).toBe(true);
    expect(['ada', 'ada@', '@example.org', 'a b@example.org', 'a@b@c', 'a@b,c'].some(isAddress)).toBe(false);
  });
  test('mailto as pages write it', () => {
    expect(readMailto('mailto:ada%40example.org?subject=Tea%20%26%20cake&body=One%0D%0ATwo&cc=a@b.c&to=x@y.z')).toEqual({ to: 'ada@example.org, x@y.z', cc: 'a@b.c', bcc: '', subject: 'Tea & cake', body: 'One\r\nTwo' });
    expect(readMailto('mailto:?subject=100%&Body=a=b')).toEqual({ to: '', cc: '', bcc: '', subject: '100%', body: 'a=b' });
    expect(readMailto('').to).toBe('');
  });
  test('whose they are', () => {
    expect([isGoogle('A@Gmail.com'), isGoogle('a@notgmail.com'), isMicrosoft('a@hotmail.co.uk'), isMicrosoft('a@live.example.org')]).toEqual([true, false, true, false]);
  });
});

test('quotes within quotes', () => {
  expect(piecesOf([1, 'a', 4, 'b', 260, 'c', 2, 'd', 7, 'e']).map(({ kind, depth }) => [kind, depth])).toEqual([['text', 0], ['quote', 1], ['quote', 2], ['signature', 0], ['small', 0]]);
});

test('the time of today, the day of what is older', () => {
  const now = new Date(2026, 5, 10, 15, 0);
  expect(whenIn(new Date(2026, 5, 10, 9, 5), now)).toMatch(/9:05/);
  expect(whenIn(new Date(2026, 5, 9, 9, 5), now)).toBe('Jun 9');
  expect(whenIn(new Date(2025, 5, 9, 9, 5), now)).toBe('Jun 9, 2025');
});
