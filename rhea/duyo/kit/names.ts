import { allContacts, digitsOf, finder, onContactsChange, type Match } from './contacts.js';

/** Whose number it is. Everybody is asked for once, and again when somebody changed. */
let find: ((number: string) => Match | null) | null = null;

export const refreshNames = async (): Promise<void> => void (find = finder(await allContacts().catch(() => [])));
export const whose = (number: string): Match | null => find?.(number) ?? null;
export const isNumber = (value: string): boolean => /^\+?[\d\s().\-/*#]{2,}$/.test(value.trim()) && digitsOf(value).length > 1;

export const followNames = (changed: () => void): (() => void) => {
  let soon: ReturnType<typeof setTimeout>;
  return onContactsChange(() => {
    clearTimeout(soon);
    soon = setTimeout(() => void refreshNames().then(changed), 100);
  });
};
