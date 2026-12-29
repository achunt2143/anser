import { answer, phone } from '#kit';
import { kept } from '#kit/db.js';

import { computeNextReset, dataLimitBytes, type TrackingPeriod } from './format.js';

export type PlanType = 'prepaid' | 'postpaid';
export type AppMode = 'PREPAID' | 'POSTPAID' | 'DATA_USAGE_ONLY';

export interface StoredBalance {
  balance: number;
  currency: string;
  timestamp: number;
}

export interface StoredTelephony {
  timestamp: number;
  calltime: number;
  smscount: number;
}

export interface StoredUsageSummary {
  timestamp: number;
  start: number;
  end: number;
  wifiTotal: number;
  mobileTotal: number;
  mobileApps: Record<string, number>;
}

export interface UsageErrors {
  INCORRECT_TOPUP_CODE: boolean;
  BALANCE_TIMEOUT: boolean;
  TOPUP_TIMEOUT: boolean;
}

export interface UsageSettings {
  fte: boolean;
  plantype: PlanType;
  dataLimit: boolean;
  dataLimitValue: number;
  dataLimitUnit: 'MB' | 'GB';
  lowLimit: boolean;
  lowLimitThreshold: number;
  lowLimitNotified: boolean;
  zeroBalanceNotified: boolean;
  dataUsageNotified: boolean;
  trackingPeriod: TrackingPeriod;
  resetTime: number;
  nextReset: number | null;
  waitingForBalance: number | null;
  waitingForTopUp: number | null;
  lastBalance: StoredBalance | null;
  lastBalanceRequest: number | null;
  lastTopUpRequest: number | null;
  lastTelephonyActivity: StoredTelephony;
  lastTelephonyReset: number;
  lastDataReset: number;
  lastCompleteDataReset: number;
  lastDataUsage: StoredUsageSummary;
  isMobileChartVisible: boolean;
  isWifiChartVisible: boolean;
  errors: UsageErrors;
}

export const NO_ICCID = 'NOICCID';
const NEXT_RESET_ALARM_KEY = 'usage.nextResetAlarm';
const SYNC_KEY = 'usage.sync';

export function defaultSettings(now = Date.now()): UsageSettings {
  return {
    fte: true,
    plantype: 'postpaid',
    dataLimit: false,
    dataLimitValue: 1,
    dataLimitUnit: 'GB',
    lowLimit: false,
    lowLimitThreshold: 3,
    lowLimitNotified: false,
    zeroBalanceNotified: false,
    dataUsageNotified: false,
    trackingPeriod: 'monthly',
    resetTime: 1,
    nextReset: null,
    waitingForBalance: null,
    waitingForTopUp: null,
    lastBalance: null,
    lastBalanceRequest: null,
    lastTopUpRequest: null,
    lastTelephonyActivity: { timestamp: now, calltime: 0, smscount: 0 },
    lastTelephonyReset: now,
    lastDataReset: now,
    lastCompleteDataReset: now,
    lastDataUsage: {
      timestamp: now,
      start: now,
      end: now,
      wifiTotal: 0,
      mobileTotal: 0,
      mobileApps: {},
    },
    isMobileChartVisible: true,
    isWifiChartVisible: false,
    errors: {
      INCORRECT_TOPUP_CODE: false,
      BALANCE_TIMEOUT: false,
      TOPUP_TIMEOUT: false,
    },
  };
}

const listeners = new Set<(iccId: string, settings: UsageSettings) => void>();
let storageBound = false;

function ensureStorageSync(): void {
  if (storageBound) return;
  storageBound = true;
  window.addEventListener('storage', (event) => {
    if (event.key !== SYNC_KEY || !event.newValue) return;
    const [iccId] = event.newValue.split('#');
    if (iccId) void loadSettings(iccId).then((loaded) => listeners.forEach((fn) => fn(iccId, loaded)));
  });
}

export function onUsageSettingsChanged(listener: (iccId: string, settings: UsageSettings) => void): () => void {
  ensureStorageSync();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const keyFor = (iccId: string | null | undefined): string => `usage.settings.${iccId || NO_ICCID}`;
const cache = new Map<string, UsageSettings>();

export function seedCachedSettings(iccId: string | null | undefined, value: UsageSettings): void {
  const key = keyFor(iccId);
  cache.set(key, value);
  void kept.set(key, value).catch(() => undefined);
}

export function clearSettingsCache(): void {
  cache.clear();
}

export async function loadSettings(iccId: string | null | undefined): Promise<UsageSettings> {
  const key = keyFor(iccId);
  const inMemory = cache.get(key);
  if (inMemory) return structuredClone(inMemory);
  const stored = await kept.get<Partial<UsageSettings> | null>(key, null);
  const base = defaultSettings();
  if (!stored) {
    cache.set(key, base);
    await kept.set(key, base);
    return structuredClone(base);
  }
  const merged: UsageSettings = {
    ...base,
    ...stored,
    errors: { ...base.errors, ...(stored.errors ?? {}) },
    lastTelephonyActivity: { ...base.lastTelephonyActivity, ...(stored.lastTelephonyActivity ?? {}) },
    lastDataUsage: { ...base.lastDataUsage, ...(stored.lastDataUsage ?? {}) },
  };
  cache.set(key, merged);
  return structuredClone(merged);
}

let writeChain: Promise<unknown> = Promise.resolve();

export function mutateSettings(
  iccId: string | null | undefined,
  updater: (current: UsageSettings) => Partial<UsageSettings>,
  silent = false,
): Promise<UsageSettings> {
  const id = iccId || NO_ICCID;
  const run = writeChain.then(async () => {
    const current = await loadSettings(id);
    const patch = updater(current);
    const next: UsageSettings = {
      ...current,
      ...patch,
      errors: patch.errors ? { ...current.errors, ...patch.errors } : current.errors,
      lastTelephonyActivity: patch.lastTelephonyActivity
        ? { ...current.lastTelephonyActivity, ...patch.lastTelephonyActivity }
        : current.lastTelephonyActivity,
      lastDataUsage: patch.lastDataUsage ? { ...current.lastDataUsage, ...patch.lastDataUsage } : current.lastDataUsage,
    };
    cache.set(keyFor(id), next);
    // Waited for: the page behind a message closes itself as soon as this is done.
    await kept.set(keyFor(id), next).catch(() => undefined);
    if (!silent) {
      try {
        localStorage.setItem(SYNC_KEY, `${id}#${Date.now()}_${Math.random()}`);
      } catch {
        // Privileged or restricted frames still notify in-process listeners below.
      }
      for (const fn of listeners) fn(id, structuredClone(next));
    }
    return structuredClone(next);
  });
  writeChain = run.catch(() => undefined);
  return run;
}

export function saveSettings(
  iccId: string | null | undefined,
  patch: Partial<UsageSettings>,
  silent = false,
): Promise<UsageSettings> {
  return mutateSettings(iccId, () => patch, silent);
}

/** Schedules or clears the `nextReset` system alarm when the tracking period or day changes. */
export async function applyResetSchedule(
  iccId: string | null | undefined,
  trackingPeriod: TrackingPeriod,
  resetTime: number,
): Promise<UsageSettings> {
  const oldAlarm = await kept.get<number | null>(NEXT_RESET_ALARM_KEY, null);
  if (oldAlarm !== null) {
    try {
      phone().mozAlarms?.remove(oldAlarm);
    } catch {
      // No alarm service in a plain browser without pretend.
    }
  }
  const when = computeNextReset(trackingPeriod, resetTime);
  let alarmId: number | null = null;
  if (when && phone().mozAlarms) {
    try {
      alarmId = await answer(phone().mozAlarms.add(when, 'ignoreTimezone', { type: 'nextReset' }));
    } catch {
      alarmId = null;
    }
  }
  await kept.set(NEXT_RESET_ALARM_KEY, alarmId);
  return saveSettings(iccId, {
    trackingPeriod,
    resetTime,
    nextReset: when ? when.getTime() : null,
  });
}

export interface NetworkInterface {
  id: string;
  type: number;
}

export interface NetworkStatsManager {
  WIFI: number;
  MOBILE?: number;
  maxStorageAge?: number;
  getAvailableNetworks(): ReturnType<typeof phone>['mozAlarms']['getAll'] extends infer _ ? { result: NetworkInterface[]; onsuccess: (() => void) | null; onerror: (() => void) | null; then?: Promise<NetworkInterface[]>['then'] } : never;
  getSamples(
    network: NetworkInterface,
    start: Date,
    end: Date,
    options?: { appManifestURL?: string; browsingTrafficOnly?: boolean },
  ): { result: { appManifestURL?: string | null; browsingTrafficOnly?: boolean; data: Array<{ date: Date | string; rxBytes?: number; txBytes?: number }> }; onsuccess: (() => void) | null; onerror: (() => void) | null };
  clearStats?(network: NetworkInterface): { onsuccess: (() => void) | null; onerror: (() => void) | null };
  getAllAlarms?(network: NetworkInterface): { result: Array<{ id: number; threshold: number }>; onsuccess: (() => void) | null; onerror: (() => void) | null };
  removeAlarms?(alarmId?: number): { result?: boolean; onsuccess: (() => void) | null; onerror: (() => void) | null };
  addAlarm?(network: NetworkInterface, threshold: number): { result: number; onsuccess: (() => void) | null; onerror: (() => void) | null };
}

export const networkStats = (): NetworkStatsManager | undefined =>
  phone<{ mozNetworkStats?: NetworkStatsManager }>().mozNetworkStats;

export function waitDomRequest<T>(req: { result?: T; error?: unknown; onsuccess: ((e?: unknown) => void) | null; onerror: ((e?: unknown) => void) | null }): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error ?? new Error('Request failed'));
  });
}

export async function syncNetworkLimitAlarm(mobileNetwork: NetworkInterface | null, settings: UsageSettings): Promise<void> {
  const stats = networkStats();
  if (!stats || !mobileNetwork) return;
  try {
    if (stats.getAllAlarms && stats.removeAlarms) {
      const existing = await waitDomRequest<Array<{ id: number }>>(stats.getAllAlarms(mobileNetwork));
      for (const alarm of existing ?? []) {
        await waitDomRequest(stats.removeAlarms(alarm.id)).catch(() => undefined);
      }
    }
    if (settings.dataLimit && stats.addAlarm) {
      const bytes = dataLimitBytes(settings.dataLimitValue, settings.dataLimitUnit);
      if (bytes > 0) await waitDomRequest(stats.addAlarm(mobileNetwork, bytes));
    }
  } catch {
    // Some devices or shims expose statistics without threshold alarms.
  }
}
