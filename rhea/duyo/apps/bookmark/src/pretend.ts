import { pretendActivity, pretendWhereNeeded } from '#kit/pretend.js';

export function pretendSite(activity: string): void {
  const phone = pretendWhereNeeded();
  phone?.stores.set('bookmarks_store', new Map(activity === 'remove-bookmark' ? [['https://example.org/', { url: 'https://example.org/', name: 'Example' }]] : []));
  phone?.send('activity', pretendActivity(activity, { type: 'url', url: 'https://example.org/', name: 'Example' }));
}
