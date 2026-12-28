import { pretendActivity, pretendWhereNeeded } from '#kit/pretend.js';

export function pretendDownloads(): void {
  const phone = pretendWhereNeeded();
  const download = (id: string, size: number, day: number) => ({ id, path: `/sdcard/downloads/${id}`, storageName: 'sdcard', storagePath: `downloads/${id}`, contentType: 'application/pdf', totalBytes: size, startTime: new Date(Date.now() - day * 86_400_000) });
  phone?.stores.set('download_store', new Map([['a', download('timetable.pdf', 812_000, 3)], ['b', download('a book with a rather long name.epub', 2_400_000, 0)]]));
  phone?.send('activity', pretendActivity('pick', { type: 'application/*' }));
}
