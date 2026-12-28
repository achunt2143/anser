import { activity } from './phone.js';

/** What other apps do with a number or a contact. Going back from it is no trouble. */
export const quietly = (name: string, data: Record<string, unknown>): void => void activity(name, data).catch(() => {});

const type = 'webcontacts/contact';
export const people = {
  view: (id: string): void => quietly('open', { type, params: { id } }),
  create: (params: Record<string, string | undefined>): void => quietly('new', { type, params }),
  /** Contacts lets the user choose somebody first, then shows the form with the number added. */
  async addTo(params: Record<string, string | undefined>): Promise<void> {
    const contact = await activity<{ id: string }>('pick', { type, fullContact: true }).catch(() => null);
    if (contact?.id) quietly('update', { type, params: { id: contact.id, ...params } });
  },
  write: (number: string): void => quietly('new', { type: 'websms/sms', number }),
};
