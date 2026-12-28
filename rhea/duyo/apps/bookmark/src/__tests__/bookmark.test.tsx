import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open, settle, tap, text } from '#kit/test/open.js';

import '../views/Remove.js';
import '../views/Save.js';

const url = 'https://example.org/';
let phone: PretendPhone;
beforeEach(() => {
  phone = pretendPhone();
  phone.stores.set('bookmarks_store', new Map());
});
const ask = async (kind: string, activity: ReturnType<typeof pretendActivity>) => {
  const { runtime } = open({ kind });
  phone.send('activity', activity);
  await settle(10);
  expect(runtime.diagnostics).toEqual([]);
};

it('adds a site under the name it is given, and answers when its message was seen', async () => {
  const activity = pretendActivity('save-bookmark', { type: 'url', url, name: 'Example', icon: 'https://example.org/i.png' });
  await ask('Bookmark.Save', activity);
  expect(document.querySelector('img')!.getAttribute('src')).toBe('https://example.org/i.png');
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' ' } });
  expect(screen.getByRole('button', { name: 'Add' }).hasAttribute('disabled')).toBe(true);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Mine' } });
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  await tap('Add');
  await vi.waitFor(() => expect(text('.rhea-toast')).toBe('Added to home screen'));
  expect(activity.answered).toBeUndefined();
  vi.advanceTimersByTime(1500);
  vi.useRealTimers();
  expect(activity.answered).toBe('saved');
  expect(phone.stores.get('bookmarks_store')!.get(url)).toMatchObject({ id: url, url, name: 'Mine' });
});

it('changes the name of one that is there', async () => {
  phone.stores.get('bookmarks_store')!.set(url, { id: url, url, name: 'Old name' });
  await ask('Bookmark.Save', pretendActivity('save-bookmark', { type: 'url', url, name: 'Example' }));
  expect([text('.rhea-header-title'), (screen.getByLabelText('Name') as HTMLInputElement).value]).toEqual(['Edit Pinned Site', 'Old name']);
});

it('removes one when the user agrees, and says so when there is none', async () => {
  const none = pretendActivity('remove-bookmark', { type: 'url', url });
  await ask('Bookmark.Remove', none);
  expect(String(none.answered)).toBe('Error: bookmark does not exist');
  phone.stores.get('bookmarks_store')!.set(url, { id: url, url, name: 'Example' });
  const activity = pretendActivity('remove-bookmark', { type: 'url', url });
  phone.send('activity', activity);
  await settle(10);
  await tap('Remove');
  await settle(10);
  expect([activity.answered, phone.stores.get('bookmarks_store')!.size]).toEqual(['removed', 0]);
});
