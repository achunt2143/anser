import { pretendPhone, pretendWhereNeeded, type PretendPhone } from '#kit/pretend.js';

import { computeNextReset, DAY, toMidnight } from './format.js';
import { SYSTEM_MANIFEST } from './service.js';
import { clearSettingsCache, defaultSettings, seedCachedSettings, type NetworkInterface, type UsageSettings } from './store.js';

export interface PretendUsageOptions {
  iccId?: string | null;
  cardState?: string;
  mcc?: string;
  mnc?: string;
  airplane?: boolean;
  roaming?: boolean;
  seedSettings?: Partial<UsageSettings> | null;
}

interface SampleRow {
  date: Date;
  rxBytes: number;
  txBytes: number;
}

function domRequest<T>(compute: () => T) {
  const req: {
    result?: T;
    error?: unknown;
    onsuccess: ((event?: unknown) => void) | null;
    onerror: ((event?: unknown) => void) | null;
  } = { onsuccess: null, onerror: null };
  void Promise.resolve().then(() => {
    try {
      req.result = compute();
      req.onsuccess?.({ target: req });
    } catch (error) {
      req.error = error;
      req.onerror?.({ target: req });
    }
  });
  return req;
}

export interface PretendUsageWorld {
  phone: PretendPhone;
  iccId: string | null;
  alarms: Map<number, { networkId: string; threshold: number }>;
  cleared: string[];
  setCard(cardState: string, iccId?: string | null, mcc?: string, mnc?: string): void;
}

export function installPretendUsage(options: PretendUsageOptions = {}, forceFreshPhone = false): PretendUsageWorld {
  if (forceFreshPhone) clearSettingsCache();
  const baseSettings = {
    'airplaneMode.status': options.airplane ? 'enabled' : 'disabled',
    'ril.data.defaultServiceId': 0,
  };
  const phone = forceFreshPhone ? pretendPhone(baseSettings) : (pretendWhereNeeded(baseSettings) ?? pretendPhone(baseSettings));

  let currentIccId: string | null = options.iccId === undefined ? '8955023000001234567' : options.iccId;
  let currentState = options.cardState ?? 'ready';
  let currentMcc = options.mcc ?? '724';
  let currentMnc = options.mnc ?? '6';

  const iccObj = Object.assign(new EventTarget(), {
    get cardState() {
      return currentState;
    },
    get iccInfo() {
      return currentIccId ? { iccid: currentIccId, mcc: currentMcc, mnc: currentMnc } : null;
    },
  });

  const iccManager = Object.assign(new EventTarget(), {
    get iccIds() {
      return currentIccId ? [currentIccId] : [];
    },
    getIccById(id: string) {
      return currentIccId && id === currentIccId ? iccObj : null;
    },
  });

  const connection = Object.assign(new EventTarget(), {
    get iccId() {
      return currentIccId;
    },
    radioState: 'enabled',
    voice: {
      connected: true,
      roaming: Boolean(options.roaming),
      relSignalStrength: 80,
      state: 'registered',
      network: { shortName: 'Vivo' },
    },
    data: {
      connected: true,
      roaming: Boolean(options.roaming),
    },
  });

  Object.defineProperty(navigator, 'mozIccManager', { value: iccManager, configurable: true, writable: true });
  Object.defineProperty(navigator, 'mozMobileConnections', { value: [connection], configurable: true, writable: true });

  const installed = [
    {
      manifestURL: 'http://email.localhost:8081/manifest.webapp',
      origin: 'http://email.localhost:8081',
      manifest: { name: 'E-Mail', icons: {} },
      launch: () => {},
    },
    {
      manifestURL: 'http://music.localhost:8081/manifest.webapp',
      origin: 'http://music.localhost:8081',
      manifest: { name: 'Music', icons: {} },
      launch: () => {},
    },
    {
      manifestURL: 'http://sms.localhost:8081/manifest.webapp',
      origin: 'http://sms.localhost:8081',
      manifest: { name: 'Messages', icons: {} },
      launch: () => {},
    },
  ];

  Object.defineProperty(navigator, 'mozApps', {
    value: {
      getSelf: () => ({
        result: { launch: () => {}, connect: () => Promise.resolve([]) },
        error: null,
        onsuccess: null as ((e: unknown) => void) | null,
        onerror: null,
        then(onOk: (v: unknown) => unknown) {
          return Promise.resolve({ launch: () => {}, connect: () => Promise.resolve([]) }).then(onOk);
        },
      }),
      mgmt: Object.assign(new EventTarget(), {
        getAll: () => Promise.resolve(installed),
        getIcon: () => Promise.resolve(new Blob()),
      }),
    },
    configurable: true,
    writable: true,
  });

  const today = toMidnight(new Date());
  const daysAgo = (n: number) => new Date(today.getTime() - n * DAY);

  const wifiRows = new Map<string, SampleRow[]>([
    [
      '*',
      [
        { date: daysAgo(6), rxBytes: 120_000_000, txBytes: 15_000_000 },
        { date: daysAgo(3), rxBytes: 210_000_000, txBytes: 24_000_000 },
        { date: today, rxBytes: 95_000_000, txBytes: 11_000_000 },
      ],
    ],
  ]);

  const mobileRows = new Map<string, SampleRow[]>([
    [
      '*',
      [
        { date: daysAgo(5), rxBytes: 68_000_000, txBytes: 12_000_000 },
        { date: daysAgo(2), rxBytes: 105_000_000, txBytes: 15_000_000 },
        { date: today, rxBytes: 48_000_000, txBytes: 12_000_000 },
      ],
    ],
    [
      `${SYSTEM_MANIFEST}#browser`,
      [
        { date: daysAgo(5), rxBytes: 40_000_000, txBytes: 5_000_000 },
        { date: daysAgo(2), rxBytes: 65_000_000, txBytes: 7_000_000 },
        { date: today, rxBytes: 25_000_000, txBytes: 3_000_000 },
      ],
    ],
    [
      'http://music.localhost:8081/manifest.webapp',
      [
        { date: daysAgo(5), rxBytes: 18_000_000, txBytes: 2_000_000 },
        { date: daysAgo(2), rxBytes: 28_000_000, txBytes: 2_000_000 },
        { date: today, rxBytes: 14_000_000, txBytes: 1_000_000 },
      ],
    ],
    [
      'http://email.localhost:8081/manifest.webapp',
      [
        { date: daysAgo(2), rxBytes: 12_000_000, txBytes: 4_000_000 },
        { date: today, rxBytes: 7_000_000, txBytes: 3_000_000 },
      ],
    ],
  ]);

  const alarms = new Map<number, { networkId: string; threshold: number }>();
  const cleared: string[] = [];
  let alarmSeq = 0;

  const statsApi = {
    WIFI: 0,
    MOBILE: 1,
    maxStorageAge: 90 * 24 * 3600,
    getAvailableNetworks: () =>
      domRequest<NetworkInterface[]>(() => {
        const list: NetworkInterface[] = [{ id: 'wifi-0', type: 0 }];
        if (currentIccId) list.push({ id: currentIccId, type: 1 });
        return list;
      }),
    getSamples: (
      network: NetworkInterface,
      start: Date,
      end: Date,
      opts?: { appManifestURL?: string; browsingTrafficOnly?: boolean },
    ) =>
      domRequest(() => {
        const table = network.type === 0 ? wifiRows : mobileRows;
        const key = opts?.appManifestURL
          ? opts.browsingTrafficOnly
            ? `${opts.appManifestURL}#browser`
            : opts.appManifestURL
          : '*';
        const rows = (table.get(key) ?? []).filter(
          (r) => r.date.getTime() >= toMidnight(start).getTime() && r.date.getTime() <= toMidnight(end).getTime() + DAY,
        );
        return {
          appManifestURL: opts?.appManifestURL ?? null,
          browsingTrafficOnly: Boolean(opts?.browsingTrafficOnly),
          data: rows,
        };
      }),
    clearStats: (network: NetworkInterface) =>
      domRequest(() => {
        cleared.push(network.id);
        if (network.type === 0) wifiRows.clear();
        else mobileRows.clear();
        return true;
      }),
    getAllAlarms: (network: NetworkInterface) =>
      domRequest(() =>
        [...alarms.entries()]
          .filter(([, entry]) => entry.networkId === network.id)
          .map(([id, entry]) => ({ id, threshold: entry.threshold })),
      ),
    removeAlarms: (id?: number) =>
      domRequest(() => {
        if (id === undefined) alarms.clear();
        else alarms.delete(id);
        return true;
      }),
    addAlarm: (network: NetworkInterface, threshold: number) =>
      domRequest(() => {
        const id = ++alarmSeq;
        alarms.set(id, { networkId: network.id, threshold });
        return id;
      }),
  };

  Object.defineProperty(navigator, 'mozNetworkStats', { value: statsApi, configurable: true, writable: true });

  if (options.seedSettings !== null && currentIccId) {
    const now = Date.now();
    const seeded: UsageSettings = {
      ...defaultSettings(now),
      fte: false,
      plantype: 'prepaid',
      dataLimit: true,
      dataLimitValue: 500,
      dataLimitUnit: 'MB',
      lowLimit: true,
      lowLimitThreshold: 5,
      isMobileChartVisible: true,
      isWifiChartVisible: true,
      nextReset: computeNextReset('monthly', 1, new Date(now))?.getTime() ?? null,
      lastBalance: { balance: 24.5, currency: 'R$', timestamp: now - 15 * 60_000 },
      lastTelephonyActivity: { timestamp: now - 5 * 60_000, calltime: 18 * 60_000, smscount: 14 },
      ...(options.seedSettings ?? {}),
    };
    seedCachedSettings(currentIccId, seeded);
  }

  return {
    phone,
    iccId: currentIccId,
    alarms,
    cleared,
    setCard(cardState, iccId = currentIccId, mcc = currentMcc, mnc = currentMnc) {
      currentState = cardState;
      currentIccId = iccId;
      currentMcc = mcc;
      currentMnc = mnc;
    },
  };
}

export function pretendUsage(): void {
  if ('mozNetworkStats' in navigator) return;
  const params = new URLSearchParams(location.search);
  const fte = params.get('fte') === '1';
  const mode = params.get('mode');
  const nosim = params.get('nosim') === '1';
  const world = installPretendUsage({
    iccId: nosim ? null : '8955023000001234567',
    mcc: mode === 'data' ? '310' : '724',
    mnc: mode === 'data' ? '260' : '6',
    seedSettings: nosim
      ? null
      : {
          fte,
          plantype: mode === 'postpaid' ? 'postpaid' : 'prepaid',
        },
  });

  // Auto-answer Vivo balance (4850) and top-up (7000) SMS queries in browser DEV mode.
  const origAnswer = world.phone.answerMessage;
  world.phone.answerMessage = (number, body) => {
    if (number === '4850') {
      setTimeout(() => world.phone.receive('4850', '2026122912000001110010228.75'), 120);
    } else if (number === '7000') {
      setTimeout(() => {
        if (body === '0000') world.phone.receive('7000', 'Verifique o codigo de recarga');
        else {
          world.phone.receive('7000', 'Voce recarregou R$ 15.00');
          world.phone.receive('4850', '2026122912010001110010239.50');
        }
      }, 150);
    }
    return origAnswer(number, body);
  };
}
