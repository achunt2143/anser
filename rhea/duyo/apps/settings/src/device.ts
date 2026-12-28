import { phone } from '#kit';

/** What this phone has. Anser's own word for it, which the interfaces of Firefox OS had none for. */
export const has = (part: string): unknown => (window as unknown as { __rheaCompat?: { device(part: string): unknown } }).__rheaCompat?.device(part);

export const hasLightSensor = (): boolean => ((has('sensors') as string[] | undefined) ?? []).includes('light');

export interface InstalledApp {
  manifestURL: string;
  origin: string;
  manifest: { name: string; role?: string; type?: string; icons?: Record<string, string>; inputs?: Record<string, { name: string; types?: string[]; locales?: Record<string, { name?: string }> }> };
  launch(entry?: string): void;
}

export const installedApps = async (): Promise<InstalledApp[]> => [...(await phone<{ mozApps: { mgmt: { getAll(): PromiseLike<InstalledApp[]> } } }>().mozApps.mgmt.getAll())];
