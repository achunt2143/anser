import { phone, settings } from '#kit';
import { sameNumber } from '#kit/contacts.js';

/** The number of the voicemail: the SIM card's own, or the one from Settings. */
export async function voicemailNumber(): Promise<string> {
  const own = phone<{ mozVoicemail?: { getNumber(serviceId: number): string } }>().mozVoicemail?.getNumber(0);
  if (own) return own;
  const set = await settings.get<string | string[]>('ril.iccInfo.mbdn', '');
  return (Array.isArray(set) ? set[0] : set) ?? '';
}
export const isVoicemail = async (number: string): Promise<boolean> => {
  const own = await voicemailNumber();
  return !!number && !!own && (own === number || sameNumber(own, number));
};
