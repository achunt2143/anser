import { expect, test } from 'vitest';

import { partsOf } from '../links.js';

const links = (text: string) => partsOf(text).flatMap(({ link }) => (link ? [`${link.kind} ${link.to}`] : []));

test('finds addresses and numbers, and leaves the rest', () => {
  expect(links('See https://example.org/a?b=1, or example.org/x.')).toEqual(['url https://example.org/a?b=1', 'url http://example.org/x']);
  expect(links('(see www.example.com) Write to ada@example.org!')).toEqual(['url http://www.example.com', 'email ada@example.org']);
  expect(links('Call +44 20 7946 0999 or 0800-555-0199, code 1234')).toEqual(['phone +44 20 7946 0999', 'phone 0800-555-0199']);
  expect(links('On 2026-12-27 at 14.30 it was 1.000.000 for 12.12.2026')).toEqual([]);
  expect(links('See you tomorrow.Then we eat. Version 1.2.3')).toEqual([]);
});

test('loses nothing of the text', () => {
  const text = 'a (http://x.org/y) b@c.de, 0123 45678.\nEnd';
  expect(partsOf(text).map((part) => part.text).join('')).toBe(text);
});
