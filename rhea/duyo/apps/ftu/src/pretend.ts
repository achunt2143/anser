import { pretendSettings } from '../../settings/src/pretend.js';

const VCARD = 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Gander;Gus;;;\r\nFN:Gus Gander\r\nTEL;TYPE=CELL:5550144\r\nEND:VCARD\r\n';

/** A phone nobody has used yet, with a SIM card in it that asks for its PIN (1234), and one contact on its memory card. */
export function pretendNewPhone(state = new URLSearchParams(location.search).get('card') ?? 'pinRequired', more: Record<string, unknown> = {}) {
  const set = pretendSettings({ 'geolocation.enabled': true, 'wifi.enabled': false, ...more });
  set.card.cardState = state;
  Object.assign(set.line.voice, { connected: false, network: null });
  if (state === 'absent') Object.assign(set.line, { iccId: null });
  set.phone.files.set('contacts/gander.vcf', new File([VCARD], 'gander.vcf', { type: 'text/vcard' }));
  return set;
}
