import { activity, dataStore, settings, type DataStore } from '#kit';
import { view } from '@duyojs/duyo';

import { installedApps } from '../device.js';
import spec from './Home.view.json';
import type { CodeBehind } from './Home.view.gen.js';

const HOME = 'homescreen.manifestURL';
/** The older home screen keeps its settings in a store of its own. */
const storeOf = (home: string) => (home.includes('verticalhome.') ? 'vertical_preferences_store' : 'homescreen_settings');

export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(settings.watch<Blob | string | null>('wallpaper.image', null, (picture) => this.$.wallpaper.setSrc(picture ?? '')));
    this.onDestroy(settings.watch(HOME, '', (home) => void this.homeIs(home)));
    void installedApps().then((apps) => {
      if (this.destroyed) return;
      const homes = apps.filter(({ manifest }) => manifest.role === 'homescreen');
      this.$.homes.setShowing(homes.length > 1);
      this.$.home.setOptions(homes.map(({ manifestURL, manifest }) => ({ value: manifestURL, label: manifest.name })));
    });
  },
  async homeIs(home: string) {
    this.$.home.setValue(home);
    const store = await dataStore(storeOf(home));
    const kept = await store?.get('grid.cols');
    this.store = store;
    if (!this.destroyed) this.$.columns.setValue(Number(kept ?? 3));
  },
  columnsChosen() {
    const value = this.$.columns.value as number;
    void (this.store as DataStore | null)?.put(value, 'grid.cols');
    return true;
  },
  homeChosen() {
    void settings.set({ [HOME]: this.$.home.value });
    return true;
  },
  async wallpaperTapped() {
    const picked = await activity<{ blob?: Blob }>('pick', { type: ['wallpaper', 'image/*'], includeLocked: false }).catch(() => null);
    if (picked?.blob) await settings.set({ 'wallpaper.image': picked.blob });
  },
} satisfies CodeBehind & Record<string, unknown>);
