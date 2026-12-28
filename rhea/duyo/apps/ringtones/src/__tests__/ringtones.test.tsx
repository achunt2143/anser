import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open, settle, tap, text, texts } from '#kit/test/open.js';

import { builtIn, create, forget, sections, use } from '../tones.js';
import '../views/Manage.js';
import '../views/Pick.js';
import '../views/Share.js';

const sound = new Blob(['x'], { type: 'audio/ogg' });
let phone: PretendPhone;
beforeEach(() => {
  phone = pretendPhone({ 'dialer.ringtone.default.id': 'builtin:ringtone/ringer_zen' });
  URL.createObjectURL = () => 'blob:tone';
  URL.revokeObjectURL = () => {};
  vi.stubGlobal('fetch', async () => ({ arrayBuffer: async () => new ArrayBuffer(2) }));
});

it('lists the tones of the phone, of the user and of the card', async () => {
  phone.files.set('Ringtones/Harbour.ogg', sound);
  phone.files.set('Ringtones/.hidden.ogg', sound);
  phone.files.set('Notifications/Drop.ogg', sound);
  await create('Lights', 'Band', sound);
  const all = await sections(['alerttone', 'ringtone'], true);
  expect(all.map(({ title }) => title)).toEqual(['Anser Alerts', 'My Alerts', 'Anser Ringtones', 'My Ringtones']);
  expect(all[0]!.tones[0]!.id).toBe('none:none');
  expect(all[1]!.tones.map(({ name }) => name)).toEqual(['Drop']);
  expect(all[3]!.tones.map(({ name, detail }) => [name, detail])).toEqual([['Harbour', 'SD Card'], ['Lights', 'Band']]);
});

it('numbers tones of the same name', async () => {
  const names = [];
  for (let i = 0; i < 3; i++) names.push((await create('Same', 'Band', sound)).name);
  names.push((await create('Same', 'Other', sound)).name, (await create('Same (7)', 'Band', sound)).name);
  expect(names).toEqual(['Same', 'Same (1)', 'Same (2)', 'Same', 'Same (7)']);
});

it('has the phone use its own tone again when the one in use is deleted', async () => {
  const tone = await create('Gone', '', sound);
  await use('ringtone', tone);
  expect([phone.settings['dialer.ringtone.id'], phone.settings['dialer.ringtone.name']]).toEqual([tone.id, 'Gone']);
  await forget(tone);
  expect(phone.settings['dialer.ringtone.id']).toBe('builtin:ringtone/ringer_zen');
  expect(phone.settings['dialer.ringtone.name']).toEqual({ l10nID: builtIn('ringtone').find(({ id }) => id.endsWith('ringer_zen'))!.l10nID });
});

it('gives the tone that is chosen, and shows the one in use', async () => {
  const activity = pretendActivity('pick', { type: 'alerttone', allowNone: true, currentToneID: 'none:none' });
  const { runtime } = open({ kind: 'Ringtones.Pick' });
  phone.send('activity', activity);
  await settle(150);
  const ticked = () => [...document.querySelectorAll('[aria-checked=true]')].map((e) => e.textContent);
  expect([ticked(), screen.getByRole('button', { name: 'Set' }).hasAttribute('disabled'), runtime.diagnostics]).toEqual([['None'], true, []]);
  const second = document.querySelectorAll<HTMLElement>('.tone')[1]!;
  fireEvent.click(second);
  await settle(10);
  expect(ticked()).toEqual([second.textContent]);
  await tap('Set');
  await settle(10);
  const first = builtIn('alerttone').sort((a, b) => a.name.localeCompare(b.name))[0]!;
  expect(activity.answered).toMatchObject({ id: first.id, name: first.name, l10nID: first.l10nID, blob: expect.any(Blob) });
});

it('makes a ringtone of a song that is shared', async () => {
  const activity = pretendActivity('share', { blobs: [sound], filenames: ['a.ogg'], metadata: [{ title: 'Northern', artist: 'Feathers' }] });
  open({ kind: 'Ringtones.Share' });
  phone.send('activity', activity);
  await settle(10);
  expect([text('.song-title'), text('.song-artist')]).toEqual(['Northern', 'Feathers']);
  fireEvent.click(screen.getByRole('switch'));
  await tap('Save');
  await settle(150);
  expect(text('.rhea-toast')).toBe('Ringtone set as default.');
  expect([phone.settings['dialer.ringtone'], phone.settings['dialer.ringtone.name']]).toEqual([expect.any(Blob), 'Northern']);
  await settle(1600);
  expect(activity.answered).toEqual({});
});

it('adds, plays and deletes tones', async () => {
  phone.answerActivity = () => ({ blob: sound, name: 'music/River.ogg', metadata: null });
  const { runtime } = open({ kind: 'Ringtones.Manage' });
  await settle(150);
  await tap('Add');
  await settle(10);
  expect(text('.song-title')).toBe('River.ogg');
  await tap('Save');
  await settle(150);
  expect(texts('.tone .rhea-item-title')).toContain('River.ogg');
  await tap('More about River.ogg');
  expect(texts('.rhea-menu [role=option], .rhea-menu button').join()).toContain('Delete ringtone');
  await tap('Delete ringtone');
  await settle(10);
  await tap('Delete');
  await settle(150);
  expect(texts('.tone .rhea-item-title')).not.toContain('River.ogg');
  expect([text('.rhea-toast'), runtime.diagnostics]).toEqual(['Ringtone deleted.', []]);
});
