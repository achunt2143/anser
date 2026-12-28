import { answer, phone, settings, type Request } from '#kit';
import { connection } from '#kit/mobile.js';
import { zoneOfNetwork } from '#kit/zones.js';

interface Port {
  postMessage(message: unknown): void;
}
type Apps = { mozApps?: { getSelf(): Request<{ connect(name: string): Promise<Port[]> }> } };

/** The system starts this app, waits for some of its steps, and keeps the Home button to itself until it is `done`. */
export function systemPort(): (message: unknown) => void {
  const { mozApps } = phone<Apps>();
  const ports = Promise.resolve(mozApps && answer(mozApps.getSelf()).then((app) => app.connect('ftucomms')));
  return (message) => void ports.then((all) => all?.forEach((port) => port.postMessage(message))).catch((error: unknown) => console.warn('The system does not listen', error));
}

const newer = (now: string, before: string): boolean => {
  const [a, b] = [now, before].map((text) => text.split('.').map(Number));
  return a![0]! > b![0]! || (a![0] === b![0] && (a![1] ?? 0) > (b![1] ?? 0));
};
/** Whether the phone was set up before, with an older version. */
export async function isUpgrade(): Promise<boolean> {
  const [now, before] = [await settings.get('deviceinfo.os', ''), await settings.get('deviceinfo.previous_os', '')];
  return !!now && !!before && newer(now, before);
}

/** The time zone of the mobile network the phone is in, if that says it. */
export async function networkZone(): Promise<string | null> {
  const { connected, network } = connection()?.voice ?? {};
  return connected && network ? zoneOfNetwork(network) : null;
}
