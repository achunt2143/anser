import { fireEvent } from '@testing-library/react';
import { expect, it } from 'vitest';

import { pretendActivity, pretendPhone } from '#kit/pretend.js';
import { open, settle, text, texts } from '#kit/test/open.js';

import '../views/Pick.js';

const download = (name: string) => ({ id: name, path: `/sdcard/downloads/${name}`, storagePath: `downloads/${name}`, contentType: 'application/pdf', totalBytes: 1536, startTime: new Date() });
const ask = async (names: string[]) => {
  const phone = pretendPhone();
  phone.stores.set('download_store', new Map(names.map((name) => [name, download(name)])));
  const activity = pretendActivity('pick', { type: 'application/*' });
  const { runtime } = open({ kind: 'Download.Pick' });
  phone.send('activity', activity);
  await settle(10);
  expect(runtime.diagnostics).toEqual([]);
  return { phone, activity };
};

it('gives the file that is chosen, the newest first', async () => {
  const { phone, activity } = await ask(['old.pdf', 'new.pdf']);
  expect(texts('.rhea-item-text')).toEqual(['new.pdfToday · 1.5 KB', 'old.pdfToday · 1.5 KB']);
  fireEvent.click(document.querySelectorAll('.rhea-item')[1]!);
  await settle();
  expect(text('.rhea-toast')).toBe('This file is no longer there');
  phone.files.set('downloads/new.pdf', new Blob(['x'], { type: 'application/pdf' }));
  fireEvent.click(document.querySelectorAll('.rhea-item')[0]!);
  await settle();
  expect(activity.answered).toMatchObject({ name: 'new.pdf', type: 'application/pdf', size: 1536 });
});

it('says when there are none', async () => {
  await ask([]);
  expect(text('.rhea-empty')).toBe('No downloads');
});
