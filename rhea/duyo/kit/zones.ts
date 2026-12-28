/** The time zones, as Gaia lists them: by region, each with a city people know. */
export interface Zone {
  city: string;
  name?: string;
  /** Where it is not region/city. */
  id?: string;
}

export const zones = async (): Promise<Record<string, Zone[]>> => (await import('../../shared/resources/tz.json')).default as Record<string, Zone[]>;
export const zoneId = (region: string, { id, city }: Zone): string => id ?? `${region}/${city}`;
export const cityText = ({ city, name }: Zone): string => name ?? city.split('/').pop()!.replace(/_/g, ' ');

/** The zone of a mobile network, where its country has only one. */
export async function zoneOfNetwork({ mcc, mnc }: { mcc?: string | null; mnc?: string | null }): Promise<string | null> {
  if (!mcc) return null;
  const known = ((await import('../../shared/resources/apn_tz.json')).default as Record<string, string | Record<string, string>>)[mcc];
  return (typeof known === 'string' ? known : known?.[mnc ?? '']) ?? null;
}
