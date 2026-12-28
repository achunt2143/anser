import { settings } from '#kit';

import { installedApps, type InstalledApp } from './device.js';

const ENABLED = 'keyboard.enabled-layouts';
/** What a page must be able to rely on: letters, and digits. */
const NEEDED = ['text', 'number'];

type Enabled = Record<string, Record<string, boolean>>;

export interface Layout {
  app: InstalledApp;
  id: string;
  name: string;
  types: string[];
  enabled: boolean;
}

/** Every layout of every keyboard on the phone, in the order the keyboard names them. */
export async function layouts(): Promise<Layout[]> {
  const enabled = await settings.get<Enabled>(ENABLED, {});
  return (await installedApps())
    .filter(({ manifest }) => manifest.role === 'input' && manifest.inputs)
    .flatMap((app) =>
      Object.entries(app.manifest.inputs!).map(([id, input]) => ({
        app,
        id,
        name: input.locales?.['en-US']?.name ?? input.name,
        types: input.types ?? [],
        enabled: !!enabled[app.manifestURL]?.[id],
      })),
    );
}

/** Which of the needed kinds nothing would be left for without this layout. */
export const missingWithout = (all: Layout[], one: Layout): string | undefined =>
  NEEDED.find((type) => one.types.includes(type) && !all.some((other) => other !== one && other.enabled && other.types.includes(type)));

export async function enable({ app, id }: Layout, on: boolean): Promise<void> {
  const enabled = await settings.get<Enabled>(ENABLED, {});
  const mine = { ...enabled[app.manifestURL] };
  if (on) mine[id] = true;
  else delete mine[id];
  await settings.set({ [ENABLED]: { ...enabled, [app.manifestURL]: mine } });
}

export const followLayouts = (changed: () => void): (() => void) => settings.watch(ENABLED, {}, changed);
