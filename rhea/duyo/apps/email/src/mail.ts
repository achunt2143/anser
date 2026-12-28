import { startEngine, type Account, type Accounts, type Folder, type Folders, type Lock, type MailApi, type Slice } from './engine.js';

/** The accounts and the folders of the one that is shown. The pages ask here, and hear of changes. */

export let api: MailApi;
let accounts: Accounts | null = null;
let folders: Folders | null = null;
let current: Account | null = null;
let begun: Promise<void> | null = null;

/** The locks for each check of the mail in the background, until it is over. */
const locks = new Map<string, Lock[]>();
export function letSleep(accountIds: string[]): void {
  const key = `id${accountIds.join(' ')}`;
  for (const lock of locks.get(key) ?? []) lock.unlock();
  locks.delete(key);
}
/** No check takes longer; what is still on its way then comes with the next one. */
const LONGEST_CHECK = 45_000;

const heard = new Set<() => void>();
export const onMail = (changed: () => void): (() => void) => {
  heard.add(changed);
  return () => void heard.delete(changed);
};
const tell = (): void => {
  for (const changed of [...heard]) changed();
};

/** Calls `changed` once for everything that happens to a list in one go. The engine speaks before it has changed the list. */
export function follow<T>(slice: Slice<T>, changed: () => void): void {
  let soon: ReturnType<typeof setTimeout> | undefined;
  const later = () => void (soon ??= setTimeout(() => ((soon = undefined), changed()), 16));
  slice.onsplice = later;
  slice.onchange = later;
  slice.onstatus = later;
}
const complete = <T>(slice: Slice<T>): Promise<void> => new Promise((done) => (slice.oncomplete = () => done()));

/** The engine is there, and the accounts are known. */
export const ready = (): Promise<void> =>
  (begun ??= (async () => {
    const loaded = await startEngine();
    api = loaded.api;
    loaded.part('ext/evt').on('cronSyncWakeLocks', (key, taken) => {
      locks.set(key, taken);
      setTimeout(() => locks.get(key) === taken && letSleep(key.slice(2).split(' ')), LONGEST_CHECK);
    });
    accounts = api.viewAccounts(false);
    follow(accounts, () => void accountsChanged());
    await complete(accounts);
    await show(accounts.defaultAccount ?? null);
  })());

async function accountsChanged(): Promise<void> {
  if (current && !accounts!.items.includes(current)) await show(accounts!.defaultAccount ?? null);
  tell();
}

export const allAccounts = (): Account[] => [...(accounts?.items ?? [])];
export const account = (id: string): Account | null => accounts?.getAccountById(id) ?? null;
export const isDefault = (which: Account): boolean => accounts?.defaultAccount === which;
export const shown = (): Account | null => current;
export const allFolders = (): Folder[] => [...(folders?.items ?? [])];
export const folderOf = (type: Folder['type']): Folder | null => folders?.getFirstFolderWithType(type) ?? null;

/** Another account: its folders come before anybody hears of it. */
/** Accounts whose server no longer lets the phone in. The engine tells of each once, whether somebody looks or not. */
export const shutOut = new Map<string, { problem: string; side: string }>();

export async function show(which: Account | null): Promise<void> {
  if (which === current && folders) return;
  current = which;
  folders?.die();
  folders = null;
  if (which) {
    const mine = api.viewFolders('account', which);
    await complete(mine);
    if (current !== which) return mine.die();
    folders = mine;
    follow(mine, tell);
  }
  tell();
}

/** An account that was just made is in the list a moment later. */
export async function appear(id: string): Promise<Account> {
  for (;;) {
    const found = account(id);
    if (found) return found;
    await new Promise<void>((done) => {
      const stop = onMail(() => (stop(), done()));
    });
  }
}

/** For the tests: as if the app had just begun. */
export function forgetMail(): void {
  shutOut.clear();
  begun = accounts = folders = current = null;
  heard.clear();
  locks.clear();
}
