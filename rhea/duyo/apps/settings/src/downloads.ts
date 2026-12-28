import { answer, phone, storage } from '#kit';

export interface Download extends EventTarget {
  id: string;
  url: string;
  path?: string;
  storagePath?: string;
  contentType: string;
  state: 'downloading' | 'stopped' | 'succeeded' | 'finalized';
  currentBytes: number;
  totalBytes: number;
  startTime: Date;
  pause(): Promise<unknown>;
  resume(): Promise<unknown>;
}

interface Manager extends EventTarget {
  getDownloads(): Promise<Download[]>;
  remove(download: Download): Promise<unknown>;
  clearAllDone(): Promise<unknown>;
}

const manager = () => phone<{ mozDownloadManager?: Manager }>().mozDownloadManager;
/** What the list showed last asks again after something was taken away. */
const again = new Set<() => void>();

export const downloads = {
  /** Tells all downloads, the latest first, now and at each change. */
  follow(told: (all: Download[]) => void): () => void {
    const heard = new Set<Download>();
    let over = false;
    const tell = async () => {
      const all = [...((await manager()?.getDownloads()) ?? [])].sort((a, b) => +b.startTime - +a.startTime);
      if (over) return;
      for (const one of all.filter((download) => !heard.has(download))) {
        heard.add(one);
        one.addEventListener('statechange', soon);
      }
      told(all);
    };
    const soon = () => void tell();
    again.add(soon);
    manager()?.addEventListener('downloadstart', soon);
    soon();
    return () => {
      over = true;
      again.delete(soon);
      manager()?.removeEventListener('downloadstart', soon);
      for (const one of heard) one.removeEventListener('statechange', soon);
    };
  },
  /** With its file, if that is still there. */
  async remove(download: Download): Promise<void> {
    if (download.storagePath) await answer(storage('sdcard').delete(download.storagePath)).catch(() => {});
    await manager()!.remove(download);
    for (const tell of again) tell();
  },
  /** Only the list: the files stay. */
  async forgetDone(): Promise<void> {
    await manager()!.clearAllDone();
    for (const tell of again) tell();
  },
};
