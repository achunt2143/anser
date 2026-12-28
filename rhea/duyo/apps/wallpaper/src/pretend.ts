import { pretendActivity, pretendWhereNeeded } from '#kit/pretend.js';

import { WALLPAPERS } from './wallpapers.js';

export const pretendPick = (): void => pretendWhereNeeded()?.send('activity', pretendActivity('pick', { type: 'wallpaper' }));

export async function pretendShare(): Promise<void> {
  const blob = await (await fetch(WALLPAPERS[1]!)).blob();
  pretendWhereNeeded()?.send('activity', pretendActivity('setwallpaper', { type: 'image/jpeg', number: 1, blobs: [blob] }));
}
