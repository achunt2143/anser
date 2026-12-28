/** Rhea's own picture first, then Firefox OS's, in the size that was made for the sharpest screens. */
const rhea = import.meta.glob<string>('../../../../skin/wallpaper.jpg', { query: '?url', import: 'default', eager: true });
const gaia = import.meta.glob<string>('../../../../apps/wallpaper/resources/*@2.25x.jpg', { query: '?url', import: 'default', eager: true });

export const WALLPAPERS: string[] = [...Object.values(rhea), ...Object.keys(gaia).sort().map((path) => gaia[path]!)];
