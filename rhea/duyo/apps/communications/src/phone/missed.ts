import { answer, phone, type Request } from '#kit';
import { nameOf } from '#kit/contacts.js';
import { refreshNames, whose } from '#kit/names.js';
import { notice, takeNotices } from '#kit/notes.js';

const TAG = 'missed';

/** Phone in front. It shares its app with Contacts, so it says which of the two. */
export const comeToFront = async (): Promise<void> => {
  const self = await answer(phone<{ mozApps: { getSelf(): Request<{ launch(entry: string): void } | null> } }>().mozApps.getSelf());
  self?.launch('dialer');
};

/** Tells of a call nobody took. The system's Call and Reply use the number. */
export async function tellMissed(number: string, clicked: () => void): Promise<void> {
  await refreshNames();
  const from = whose(number);
  notice('Missed call', { body: number ? `From ${from ? nameOf(from.contact) : number}` : 'From withheld number', data: { number, [TAG]: true }, icon: '/rhea/skin/icons/dialer.svg' }, () => {
    void comeToFront();
    clicked();
  });
}

/** Whoever sees the call log knows of the missed calls. */
export const closeMissed = (): void => takeNotices<Record<string, unknown> | undefined>((data) => !!data?.[TAG]);
