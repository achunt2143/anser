import { settings } from '#kit/phone.js';

import type { ProvisionedApn } from './parse.js';

const CP_APN_KEY = 'ril.data.cp.apns';
const APN_SETTINGS_KEY = 'ril.data.apnSettings';
const MCC_KEY = 'operatorvariant.mcc';
const MNC_KEY = 'operatorvariant.mnc';

export async function getMccMncCodes(serviceId = 0): Promise<{ mcc: string; mnc: string }> {
  const mccs = await settings.get<string[]>(MCC_KEY, []);
  const mncs = await settings.get<string[]>(MNC_KEY, []);
  return {
    mcc: Array.isArray(mccs) && mccs[serviceId] ? mccs[serviceId]! : '000',
    mnc: Array.isArray(mncs) && mncs[serviceId] ? mncs[serviceId]! : '00',
  };
}

/** Saves provisioned APNs into the system settings under the card's MCC/MNC and active APN slots. */
export async function provisionApns(apns: ProvisionedApn[], serviceId = 0): Promise<void> {
  const stamped = apns.map((apn) => ({ ...apn, _id: apn._id ?? crypto.randomUUID() }));
  const { mcc, mnc } = await getMccMncCodes(serviceId);

  const existingCp = structuredClone(await settings.get<Record<string, Record<string, ProvisionedApn[]>>>(CP_APN_KEY, {}));
  existingCp[mcc] ??= {};
  existingCp[mcc]![mnc] = [...(existingCp[mcc]![mnc] ?? []), ...stamped];

  const rawSettings = await settings.get<ProvisionedApn[][] | null>(APN_SETTINGS_KEY, null);
  const apnSettings = Array.isArray(rawSettings) ? structuredClone(rawSettings) : [[], []];
  while (apnSettings.length <= serviceId) apnSettings.push([]);
  const slot = apnSettings[serviceId]!;

  for (const apn of stamped) {
    const at = slot.findIndex((entry) => entry.types?.[0] === apn.types[0]);
    if (at >= 0) slot[at] = apn;
    else slot.push(apn);
  }

  await settings.set({
    [CP_APN_KEY]: existingCp,
    [APN_SETTINGS_KEY]: apnSettings,
    'apn.selections': null,
  });
}
