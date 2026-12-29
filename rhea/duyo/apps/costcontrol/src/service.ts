import { answer, installedApps, phone, settings, type InstalledApp, type Request } from '#kit';
import { notice } from '#kit/notes.js';

import {
  calculateLowerDate,
  calculateUpperDate,
  dataLimitBytes,
  DAY,
  formatSmartBytes,
  toMidnight,
} from './format.js';
import { operatorFor, type OperatorConfig } from './operators.js';
import {
  applyResetSchedule,
  loadSettings,
  mutateSettings,
  networkStats,
  NO_ICCID,
  saveSettings,
  syncNetworkLimitAlarm,
  waitDomRequest,
  type AppMode,
  type NetworkInterface,
  type StoredBalance,
  type UsageSettings,
} from './store.js';

export type SimReadyState = 'ready' | 'absent' | 'locked' | 'airplane' | 'unavailable';

export interface SimStatus {
  state: SimReadyState;
  iccId: string | null;
  mcc: string | null;
  mnc: string | null;
  operator: OperatorConfig | null;
  roaming: boolean;
  voiceConnected: boolean;
  hasCoverage: boolean;
}

export interface DailySample {
  date: number;
  value: number;
}

export interface AppUsageEntry {
  manifestURL: string;
  name: string;
  icon: string;
  appIcon?: string;
  initials: string;
  total: number;
  percent: number;
  isSystem: boolean;
  samples: DailySample[];
}

export interface DataUsageSnapshot {
  timestamp: number;
  start: number;
  end: number;
  wifi: { total: number; samples: DailySample[] };
  mobile: { total: number; samples: DailySample[]; apps: AppUsageEntry[] };
}

interface MobileConnectionLike extends EventTarget {
  iccId?: string | null;
  radioState?: string | null;
  voice?: {
    connected?: boolean;
    roaming?: boolean;
    relSignalStrength?: number | null;
  };
  data?: {
    connected?: boolean;
    roaming?: boolean;
  };
}

interface IccLike extends EventTarget {
  cardState?: string | null;
  iccInfo?: { iccid?: string; mcc?: string; mnc?: string } | null;
}

interface IccManagerLike extends EventTarget {
  iccIds?: string[];
  getIccById?(id: string): IccLike | null;
}

interface MobileMessageLike {
  send(to: string, text: string): Request<{ id: number }>;
  delete(ids: number | number[]): Request<unknown>;
  getSegmentInfoForText(text: string): Request<{ segments?: number }>;
}

export const SYSTEM_MANIFEST = 'http://system.localhost:8081/manifest.webapp';
export const BROWSER_MANIFEST = 'http://browser.localhost:8081/manifest.webapp';
const LEGACY_SYSTEM_MANIFEST = 'app://system.gaiamobile.org/manifest.webapp';
const BALANCE_TIMEOUT_MS = 5 * 60 * 1000;
const TOPUP_TIMEOUT_MS = 5 * 60 * 1000;
const ICON_PATH = '/style/icons/costcontrol_84.png';

const BUILTIN_APP_ICONS: Record<string, string> = {
  calendar: 'calendar',
  camera: 'camera',
  clock: 'clock',
  contacts: 'contacts',
  costcontrol: 'costcontrol',
  dialer: 'dialer',
  email: 'email',
  fm: 'fm',
  gallery: 'gallery',
  music: 'music',
  search: 'search',
  settings: 'settings',
  sms: 'sms',
  video: 'video',
};

export async function inspectSim(): Promise<SimStatus> {
  const nav = phone<{
    mozMobileConnections?: MobileConnectionLike[];
    mozIccManager?: IccManagerLike;
  }>();
  const stats = networkStats();
  if (!nav.mozMobileConnections || !nav.mozIccManager || !stats) {
    return {
      state: 'unavailable',
      iccId: null,
      mcc: null,
      mnc: null,
      operator: null,
      roaming: false,
      voiceConnected: false,
      hasCoverage: false,
    };
  }

  const airplane = await settings.get<string>('airplaneMode.status', 'disabled');
  if (airplane === 'enabled') {
    return {
      state: 'airplane',
      iccId: null,
      mcc: null,
      mnc: null,
      operator: null,
      roaming: false,
      voiceConnected: false,
      hasCoverage: false,
    };
  }

  const slot = Math.max(0, Number(await settings.get<number>('ril.data.defaultServiceId', 0)) || 0);
  const conn = nav.mozMobileConnections[slot] ?? nav.mozMobileConnections[0];
  const iccId = conn?.iccId || nav.mozIccManager.iccIds?.[slot] || nav.mozIccManager.iccIds?.[0] || null;
  if (!iccId) {
    return {
      state: 'absent',
      iccId: null,
      mcc: null,
      mnc: null,
      operator: null,
      roaming: false,
      voiceConnected: false,
      hasCoverage: false,
    };
  }

  const icc = nav.mozIccManager.getIccById?.(iccId) ?? null;
  const cardState = icc?.cardState ?? 'ready';
  if (cardState === 'pinRequired' || cardState === 'pukRequired') {
    return {
      state: 'locked',
      iccId,
      mcc: null,
      mnc: null,
      operator: null,
      roaming: false,
      voiceConnected: false,
      hasCoverage: false,
    };
  }
  if (!cardState || cardState === 'absent') {
    return {
      state: 'absent',
      iccId: null,
      mcc: null,
      mnc: null,
      operator: null,
      roaming: false,
      voiceConnected: false,
      hasCoverage: false,
    };
  }

  const mcc = icc?.iccInfo?.mcc ?? null;
  const mnc = icc?.iccInfo?.mnc ?? null;
  return {
    state: 'ready',
    iccId,
    mcc,
    mnc,
    operator: operatorFor(mcc, mnc),
    roaming: Boolean(conn?.voice?.roaming || conn?.data?.roaming),
    voiceConnected: Boolean(conn?.voice?.connected ?? true),
    hasCoverage: conn?.voice?.relSignalStrength !== null,
  };
}

export function appModeOf(operator: OperatorConfig | null, settings: UsageSettings): AppMode {
  if (!operator) return 'DATA_USAGE_ONLY';
  return settings.plantype === 'prepaid' ? 'PREPAID' : 'POSTPAID';
}

export async function availableNetworks(iccId: string | null): Promise<{ wifi: NetworkInterface | null; mobile: NetworkInterface | null }> {
  const stats = networkStats();
  if (!stats) return { wifi: null, mobile: null };
  try {
    const list = await waitDomRequest<NetworkInterface[]>(stats.getAvailableNetworks());
    const wifi = list.find((item) => item.type === stats.WIFI) ?? null;
    const mobile =
      (iccId ? list.find((item) => item.id === iccId) : null) ??
      list.find((item) => item.type !== stats.WIFI) ??
      null;
    return { wifi, mobile };
  } catch {
    return { wifi: null, mobile: null };
  }
}

function adaptRawSamples(raw: Array<{ date: Date | string; rxBytes?: number; txBytes?: number }> | undefined): {
  samples: DailySample[];
  total: number;
} {
  const byDay = new Map<number, number>();
  let total = 0;
  for (const entry of raw ?? []) {
    const day = toMidnight(new Date(entry.date)).getTime();
    const bytes = Math.max(0, (entry.rxBytes ?? 0) + (entry.txBytes ?? 0));
    total += bytes;
    byDay.set(day, (byDay.get(day) ?? 0) + bytes);
  }
  const samples = [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([date, value]) => ({ date, value }));
  return { samples, total };
}

function resolveAppInfo(app: InstalledApp): { name: string; icon: string; appIcon?: string; initials: string } {
  const name = app.manifest.locales?.['en-US']?.name || app.manifest.name || 'App';
  const hostMatch = /\/\/([a-z0-9-]+)\./i.exec(app.origin || app.manifestURL);
  const slug = hostMatch?.[1]?.toLowerCase() ?? '';
  const appIcon = BUILTIN_APP_ICONS[slug];
  const icons = app.manifest.icons ?? {};
  const sizes = Object.keys(icons).map(Number).filter((n) => !Number.isNaN(n)).sort((a, b) => b - a);
  const bestPath = sizes.length ? icons[String(sizes[0]!)] : '';
  const icon = bestPath
    ? /^(https?:|data:)/.test(bestPath)
      ? bestPath
      : `${app.origin.replace(/\/$/, '')}/${bestPath.replace(/^\//, '')}`
    : '';
  return {
    name,
    icon,
    appIcon,
    initials: name.slice(0, 1).toUpperCase(),
  };
}

/** Queries Wi-Fi, Mobile and per-app data statistics for the active billing period. */
export async function queryDataUsage(iccId: string | null, currentSettings?: UsageSettings): Promise<DataUsageSnapshot> {
  const settingsNow = currentSettings ?? (await loadSettings(iccId));
  const now = new Date();
  const start = calculateLowerDate(settingsNow, now);
  const endCandidate = calculateUpperDate(settingsNow, now);
  const end = endCandidate.getTime() < start.getTime() ? new Date(start.getTime() + DAY) : endCandidate;
  const stats = networkStats();
  const { wifi, mobile } = await availableNetworks(iccId);

  let wifiData: { samples: DailySample[]; total: number } = { samples: [], total: 0 };
  let mobileData: { samples: DailySample[]; total: number } = { samples: [], total: 0 };
  const perAppRaw = new Map<string, { total: number; samples: DailySample[]; info: { name: string; icon: string; appIcon?: string; initials: string } }>();

  if (stats && wifi) {
    const res = await waitDomRequest(stats.getSamples(wifi, start, end)).catch(() => null);
    if (res) wifiData = adaptRawSamples(res.data);
  }

  if (stats && mobile) {
    const res = await waitDomRequest(stats.getSamples(mobile, start, end)).catch(() => null);
    if (res) mobileData = adaptRawSamples(res.data);

    let knownApps: InstalledApp[] = [];
    try {
      knownApps = await installedApps();
    } catch {
      knownApps = [];
    }

    const candidates: Array<{
      manifestURL: string;
      queryManifest: string;
      browsingOnly?: boolean;
      info: { name: string; icon: string; appIcon?: string; initials: string };
    }> = [
      ...knownApps
        .filter((app) => app.manifestURL !== SYSTEM_MANIFEST && app.manifestURL !== LEGACY_SYSTEM_MANIFEST && !app.manifestURL.includes('//search.'))
        .map((app) => ({
          manifestURL: app.manifestURL,
          queryManifest: app.manifestURL,
          info: resolveAppInfo(app),
        })),
      {
        manifestURL: BROWSER_MANIFEST,
        queryManifest: SYSTEM_MANIFEST,
        browsingOnly: true,
        info: { name: 'Browser', icon: '', appIcon: 'search', initials: 'B' },
      },
    ];

    for (const item of candidates) {
      const appRes = await waitDomRequest(
        stats.getSamples(mobile, start, end, {
          appManifestURL: item.queryManifest,
          ...(item.browsingOnly ? { browsingTrafficOnly: true } : {}),
        }),
      ).catch(() => null);
      if (!appRes) continue;
      const adapted = adaptRawSamples(appRes.data);
      if (adapted.total > 0) {
        perAppRaw.set(item.manifestURL, { total: adapted.total, samples: adapted.samples, info: item.info });
      }
    }
  }

  const allocated = [...perAppRaw.values()].reduce((sum, entry) => sum + entry.total, 0);
  const residual = mobileData.total - allocated;
  if (residual > 0) {
    perAppRaw.set(SYSTEM_MANIFEST, {
      total: residual,
      samples: [],
      info: { name: 'Others', icon: '', appIcon: 'settings', initials: 'O' },
    });
  }

  const limitBytes = settingsNow.dataLimit ? dataLimitBytes(settingsNow.dataLimitValue, settingsNow.dataLimitUnit) : 0;
  const barMax = Math.max(1, mobileData.total, limitBytes);

  const appsList: AppUsageEntry[] = [...perAppRaw.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .map(([manifestURL, entry]) => ({
      manifestURL,
      name: entry.info.name,
      icon: entry.info.icon,
      appIcon: entry.info.appIcon,
      initials: entry.info.initials,
      total: entry.total,
      percent: Math.min(100, (entry.total / barMax) * 100),
      isSystem: manifestURL === SYSTEM_MANIFEST,
      samples: entry.samples,
    }));

  const timestamp = Date.now();
  const mobileAppsSummary: Record<string, number> = {};
  for (const app of appsList) mobileAppsSummary[app.manifestURL] = app.total;

  await saveSettings(
    iccId,
    {
      lastDataUsage: {
        timestamp,
        start: start.getTime(),
        end: end.getTime(),
        wifiTotal: wifiData.total,
        mobileTotal: mobileData.total,
        mobileApps: mobileAppsSummary,
      },
    },
    true,
  );

  return {
    timestamp,
    start: start.getTime(),
    end: end.getTime(),
    wifi: wifiData,
    mobile: { total: mobileData.total, samples: mobileData.samples, apps: appsList },
  };
}

export type BalanceRequestOutcome =
  | { status: 'success'; balance: StoredBalance | null }
  | { status: 'in_progress'; balance: StoredBalance | null }
  | { status: 'error'; details: 'airplane_mode' | 'no_service' | 'no_coverage' | 'minimum_delay' | 'non_free_in_roaming' | 'non_free' | 'request_fail'; balance: StoredBalance | null };

function addTimeoutAlarm(type: 'balanceTimeout' | 'topupTimeout', delayMs: number): Promise<number | null> {
  if (!phone().mozAlarms) return Promise.resolve(null);
  return answer(phone().mozAlarms.add(new Date(Date.now() + delayMs), 'ignoreTimezone', { type })).catch(() => null);
}

export async function requestBalanceUpdate(sim: SimStatus, force = false): Promise<BalanceRequestOutcome> {
  const settingsNow = await loadSettings(sim.iccId);
  if (sim.state === 'airplane') return { status: 'error', details: 'airplane_mode', balance: settingsNow.lastBalance };
  const operator = sim.operator;
  if (sim.state !== 'ready' || !operator?.balance || appModeOf(operator, settingsNow) !== 'PREPAID' || !sim.voiceConnected) {
    return { status: 'error', details: 'no_service', balance: settingsNow.lastBalance };
  }
  if (!sim.hasCoverage) return { status: 'error', details: 'no_coverage', balance: settingsNow.lastBalance };

  const minDelay = operator.balance.minimumDelay;
  if (!force && minDelay && settingsNow.lastBalanceRequest && Date.now() - settingsNow.lastBalanceRequest < minDelay) {
    return { status: 'error', details: 'minimum_delay', balance: settingsNow.lastBalance };
  }
  if (!force && sim.roaming && !operator.isRoamingFree) {
    return { status: 'error', details: 'non_free_in_roaming', balance: settingsNow.lastBalance };
  }
  if (!force && !sim.roaming && !operator.isFree) {
    return { status: 'error', details: 'non_free', balance: settingsNow.lastBalance };
  }
  if (
    settingsNow.waitingForBalance !== null &&
    settingsNow.lastBalanceRequest &&
    Date.now() - settingsNow.lastBalanceRequest < BALANCE_TIMEOUT_MS
  ) {
    return { status: 'in_progress', balance: settingsNow.lastBalance };
  }

  const sms = phone<{ mozMobileMessage?: MobileMessageLike }>().mozMobileMessage;
  if (!sms) return { status: 'error', details: 'request_fail', balance: settingsNow.lastBalance };
  try {
    const sent = await answer(sms.send(operator.balance.destination, operator.balance.text()));
    await answer(sms.delete([sent.id])).catch(() => undefined);
    const alarmId = await addTimeoutAlarm('balanceTimeout', BALANCE_TIMEOUT_MS);
    await saveSettings(sim.iccId, {
      waitingForBalance: alarmId,
      lastBalanceRequest: Date.now(),
    });
    return { status: 'success', balance: settingsNow.lastBalance };
  } catch {
    return { status: 'error', details: 'request_fail', balance: settingsNow.lastBalance };
  }
}

export type TopUpOutcome =
  | { status: 'success' }
  | { status: 'in_progress' }
  | { status: 'error'; details: 'airplane_mode' | 'no_service' | 'no_coverage' | 'non_free_in_roaming' | 'request_fail' };

export async function requestTopUpCode(sim: SimStatus, code: string, force = false): Promise<TopUpOutcome> {
  const trimmed = code.trim();
  if (!trimmed) return { status: 'error', details: 'request_fail' };
  if (sim.state === 'airplane') return { status: 'error', details: 'airplane_mode' };
  const settingsNow = await loadSettings(sim.iccId);
  const operator = sim.operator;
  if (sim.state !== 'ready' || !operator?.topup?.destination || !operator.topup.text || !sim.voiceConnected) {
    return { status: 'error', details: 'no_service' };
  }
  if (!sim.hasCoverage) return { status: 'error', details: 'no_coverage' };
  if (!force && sim.roaming && !operator.isRoamingFree) return { status: 'error', details: 'non_free_in_roaming' };

  if (
    !force &&
    settingsNow.waitingForTopUp !== null &&
    settingsNow.lastTopUpRequest &&
    Date.now() - settingsNow.lastTopUpRequest < TOPUP_TIMEOUT_MS
  ) {
    return { status: 'in_progress' };
  }

  const sms = phone<{ mozMobileMessage?: MobileMessageLike }>().mozMobileMessage;
  if (!sms) return { status: 'error', details: 'request_fail' };
  try {
    const body = operator.topup.text.replace(/&code/g, trimmed);
    const sent = await answer(sms.send(operator.topup.destination, body));
    await answer(sms.delete([sent.id])).catch(() => undefined);
    const alarmId = await addTimeoutAlarm('topupTimeout', TOPUP_TIMEOUT_MS);
    await saveSettings(sim.iccId, {
      waitingForTopUp: alarmId,
      lastTopUpRequest: Date.now(),
    });
    return { status: 'success' };
  } catch {
    return { status: 'error', details: 'request_fail' };
  }
}

export async function resetDataUsage(iccId: string | null, which: 'mobile' | 'wifi' | 'all'): Promise<void> {
  const stats = networkStats();
  const { wifi, mobile } = await availableNetworks(iccId);
  if (stats?.clearStats) {
    if ((which === 'wifi' || which === 'all') && wifi) {
      await waitDomRequest(stats.clearStats(wifi)).catch(() => undefined);
    }
    if ((which === 'mobile' || which === 'all') && mobile) {
      await waitDomRequest(stats.clearStats(mobile)).catch(() => undefined);
    }
  }
  const now = Date.now();
  const updated = await saveSettings(
    iccId,
    which === 'all'
      ? { lastCompleteDataReset: now, lastDataReset: now, dataUsageNotified: false }
      : { lastDataReset: now, ...(which === 'mobile' ? { dataUsageNotified: false } : {}) },
  );
  if ((which === 'mobile' || which === 'all') && mobile) {
    await syncNetworkLimitAlarm(mobile, updated);
  }
}

export async function resetTelephonyCounters(iccId: string | null): Promise<UsageSettings> {
  const now = Date.now();
  return saveSettings(iccId, {
    lastTelephonyReset: now,
    lastTelephonyActivity: { calltime: 0, smscount: 0, timestamp: now },
  });
}

export async function checkBalanceThresholds(iccId: string | null, balance: StoredBalance, current?: UsageSettings): Promise<void> {
  const s = current ?? (await loadSettings(iccId));
  if (balance.balance === 0 && !s.zeroBalanceNotified) {
    notice('Usage', {
      body: 'Balance has reached zero, no phone credit remaining.',
      icon: ICON_PATH,
      tag: 'usage-balance',
      data: 'zeroBalance',
    });
    await saveSettings(iccId, { zeroBalanceNotified: true });
  } else if (s.lowLimit && balance.balance < s.lowLimitThreshold && !s.lowLimitNotified) {
    notice('Low balance', {
      body: `${balance.currency}${balance.balance.toFixed(2)} remaining phone credit`,
      icon: ICON_PATH,
      tag: 'usage-balance',
      data: 'lowBalance',
    });
    await saveSettings(iccId, { lowLimitNotified: true });
  }
}

/** Processes an incoming SMS from the operator for balance updates or top-up confirmation. */
export async function handleSmsReceived(sms: { id?: number; sender: string; body: string }): Promise<boolean> {
  const sim = await inspectSim();
  const operator = sim.operator;
  if (!operator) return false;
  const s = await loadSettings(sim.iccId);

  const fromBalance = Boolean(operator.balance?.senders.includes(sms.sender));
  const fromTopup = Boolean(operator.topup?.senders?.includes(sms.sender));
  if (!fromBalance && !fromTopup) return false;

  let balanceMatch: RegExpMatchArray | null = null;
  if (operator.balance) {
    balanceMatch = sms.body.match(new RegExp(operator.balance.regexp));
    if (!balanceMatch && operator.balance.zeroRegexp && new RegExp(operator.balance.zeroRegexp).test(sms.body)) {
      balanceMatch = ['0.00', '0', '00'];
    }
  }

  const isTopUpOk =
    (!balanceMatch || balanceMatch.length < 2) &&
    Boolean(operator.topup?.confirmationRegexp && new RegExp(operator.topup.confirmationRegexp).test(sms.body));
  const isTopUpErr =
    (!balanceMatch || balanceMatch.length < 2) &&
    !isTopUpOk &&
    Boolean(operator.topup?.incorrectCodeRegexp && new RegExp(operator.topup.incorrectCodeRegexp).test(sms.body));

  if ((!balanceMatch || balanceMatch.length < 2) && !isTopUpOk && !isTopUpErr) return false;

  const msgManager = phone<{ mozMobileMessage?: MobileMessageLike }>().mozMobileMessage;
  if (
    sms.id !== undefined &&
    msgManager &&
    ((balanceMatch && s.waitingForBalance !== null) || (isTopUpOk && s.waitingForTopUp !== null))
  ) {
    await answer(msgManager.delete([sms.id])).catch(() => undefined);
  }

  if (balanceMatch && balanceMatch.length >= 2) {
    const whole = balanceMatch[1]!.replace(/[^0-9]/g, '') || '0';
    const cents = balanceMatch[2] || '0';
    const newBalance: StoredBalance = {
      balance: Number.parseFloat(`${whole}.${cents}`),
      currency: operator.currency,
      timestamp: Date.now(),
    };
    if (s.waitingForBalance !== null) phone().mozAlarms?.remove(s.waitingForBalance);
    const updated = await saveSettings(sim.iccId, {
      lastBalance: newBalance,
      waitingForBalance: null,
      errors: { ...s.errors, BALANCE_TIMEOUT: false },
    });
    await checkBalanceThresholds(sim.iccId, newBalance, updated);
    return true;
  }

  if (isTopUpOk) {
    if (s.waitingForTopUp !== null) phone().mozAlarms?.remove(s.waitingForTopUp);
    await saveSettings(sim.iccId, {
      waitingForTopUp: null,
      lowLimitNotified: false,
      zeroBalanceNotified: false,
      errors: { ...s.errors, TOPUP_TIMEOUT: false, INCORRECT_TOPUP_CODE: false },
    });
    return true;
  }

  if (s.waitingForTopUp !== null) phone().mozAlarms?.remove(s.waitingForTopUp);
  await saveSettings(sim.iccId, {
    waitingForTopUp: null,
    lowLimitNotified: false,
    zeroBalanceNotified: false,
    errors: { ...s.errors, INCORRECT_TOPUP_CODE: true },
  });
  notice('Usage', {
    body: 'Incorrect top-up code entered.',
    icon: ICON_PATH,
    tag: 'usage-topup',
    data: 'topUpError',
  });
  return true;
}

export async function handleSmsSent(sms: { receiver?: string; body: string }): Promise<void> {
  const sim = await inspectSim();
  const iccId = sim.iccId || NO_ICCID;
  const s = await loadSettings(iccId);
  if (sim.operator?.balance && sms.receiver === sim.operator.balance.destination) return;
  if (sim.operator?.topup?.destination && sms.receiver === sim.operator.topup.destination) return;

  if (appModeOf(sim.operator, s) === 'PREPAID') {
    void requestBalanceUpdate(sim, false);
  }

  let segments = 1;
  const msgManager = phone<{ mozMobileMessage?: MobileMessageLike }>().mozMobileMessage;
  if (msgManager) {
    try {
      const info = await answer(msgManager.getSegmentInfoForText(sms.body));
      segments = Math.max(1, Number(info?.segments) || 1);
    } catch {
      segments = 1;
    }
  }
  await mutateSettings(iccId, (latest) => ({
    lastTelephonyActivity: {
      ...latest.lastTelephonyActivity,
      timestamp: Date.now(),
      smscount: latest.lastTelephonyActivity.smscount + segments,
    },
  }));
}

export async function handleCallEnded(call: { direction?: string; duration?: number }): Promise<void> {
  if (call.direction && call.direction !== 'outgoing') return;
  const sim = await inspectSim();
  const iccId = sim.iccId || NO_ICCID;
  const s = await loadSettings(iccId);
  if (appModeOf(sim.operator, s) === 'PREPAID') {
    void requestBalanceUpdate(sim, false);
  }
  const added = Math.max(0, Number(call.duration) || 0);
  await mutateSettings(iccId, (latest) => ({
    lastTelephonyActivity: {
      ...latest.lastTelephonyActivity,
      timestamp: Date.now(),
      calltime: latest.lastTelephonyActivity.calltime + added,
    },
  }));
}

export async function handleAlarm(alarm: { data?: { type?: string } }): Promise<void> {
  const sim = await inspectSim();
  const iccId = sim.iccId || NO_ICCID;
  const s = await loadSettings(iccId);
  const kind = alarm.data?.type;
  if (kind === 'balanceTimeout') {
    await saveSettings(iccId, {
      waitingForBalance: null,
      errors: { ...s.errors, BALANCE_TIMEOUT: true },
    });
  } else if (kind === 'topupTimeout') {
    await saveSettings(iccId, {
      waitingForTopUp: null,
      errors: { ...s.errors, TOPUP_TIMEOUT: true },
    });
  } else if (kind === 'nextReset') {
    await resetDataUsage(iccId, 'all');
    await resetTelephonyCounters(iccId);
    await applyResetSchedule(iccId, s.trackingPeriod, s.resetTime);
  }
}

export async function handleNetworkAlarm(): Promise<void> {
  const sim = await inspectSim();
  const iccId = sim.iccId || NO_ICCID;
  const s = await loadSettings(iccId);
  const limit = formatSmartBytes(dataLimitBytes(s.dataLimitValue, s.dataLimitUnit));
  notice(`${limit} of data used`, {
    body: 'You’ve reached the limit you selected',
    icon: ICON_PATH,
    tag: 'usage-data-limit',
    data: 'dataUsage',
  });
  await saveSettings(iccId, { dataUsageNotified: true });
}
