import { activity, answer, onActivity, onMessage, onShown, onTimeChange, phone, settings, type Request, type Stack } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import type { ChartModel } from '../chart.js';
import {
  dataLimitBytes,
  formatBytes,
  formatPeriod,
  formatTimestamp,
  longDate,
  shortDate,
  telephonyMinutes,
} from '../format.js';
import {
  appModeOf,
  handleAlarm,
  handleCallEnded,
  handleNetworkAlarm,
  handleSmsReceived,
  handleSmsSent,
  inspectSim,
  queryDataUsage,
  requestBalanceUpdate,
  type AppUsageEntry,
  type DataUsageSnapshot,
  type SimReadyState,
  type SimStatus,
} from '../service.js';
import { loadSettings, onUsageSettingsChanged, saveSettings, type UsageSettings } from '../store.js';
import './AppDetail.js';
import './AppUsageRow.js';
import './Fte.js';
import './Settings.js';
import './TopUp.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';

const NON_READY_TEXT: Record<Exclude<SimReadyState, 'ready'>, [string, string]> = {
  airplane: ['Airplane Mode', 'Please, turn off airplane mode to enable Usage.'],
  absent: ['No SIM card', 'Insert a SIM card to enable Usage.'],
  locked: ['Locked SIM card', 'Unlock your SIM card to enable Usage.'],
  unavailable: ['No SIM card', 'Insert a SIM card to enable Usage.'],
};

const BALANCE_ERRORS: Record<string, string> = {
  airplane_mode: 'Turn off airplane mode to update your balance or top up.',
  no_service: 'You need phone coverage to update your balance or top up.',
  no_coverage: 'You need phone coverage to update your balance or top up.',
  topup_timeout: 'Update your balance to confirm. If balance is unchanged, try topping up again.',
  balance_error: 'Balance didn’t update correctly. Try updating manually.',
  non_free_in_roaming: 'Roaming: no automatic balance update. You might be charged for updating manually.',
  request_fail: 'Balance didn’t update correctly. Try updating manually.',
};

export default view(spec, {
  create() {
    this.inherited();
    this.sim = null as SimStatus | null;
    this.settings = null as UsageSettings | null;
    this.snapshot = null as DataUsageSnapshot | null;
    this.activeTab = 'left' as 'left' | 'data';
    this.fteShown = false;

    this.onDestroy(
      settings.watch('airplaneMode.status', 'disabled', () => {
        void this.reload();
      }),
    );
    this.onDestroy(
      onUsageSettingsChanged((_iccId, updated) => {
        this.settings = updated;
        this.renderState();
      }),
    );
    this.onDestroy(onShown((shown) => shown && void this.reload()));
    this.onDestroy(onTimeChange(() => this.renderState()));

    onActivity((req) => {
      const name = req.source.name;
      if (name === 'costcontrol/data_usage') this.selectTab('data');
      else if (name === 'costcontrol/balance' || name === 'costcontrol/telephony') this.selectTab('left');
    });

    onMessage<{ clicked?: boolean; data?: unknown }>('notification', (note) => {
      if (!note.clicked) return;
      const getSelf = phone<{ mozApps?: { getSelf?(): Request<{ launch(): void }> } }>().mozApps?.getSelf;
      if (getSelf) void answer(getSelf()).then((self) => self?.launch?.()).catch(() => undefined);
      const kind = String(note.data ?? '');
      if (kind === 'topUpError') {
        this.selectTab('left');
        this.openTopUp('incorrect_code');
      } else if (kind === 'lowBalance' || kind === 'zeroBalance') {
        this.selectTab('left');
      } else if (kind === 'dataUsage') {
        this.selectTab('data');
      }
    });

    onMessage<{ id?: number; sender: string; body: string }>('sms-received', (sms) => {
      void handleSmsReceived(sms).then((handled) => handled && this.reload());
    });
    onMessage<{ receiver?: string; body: string }>('sms-sent', (sms) => {
      void handleSmsSent(sms).then(() => this.reload());
    });
    onMessage<{ direction?: string; duration?: number }>('telephony-call-ended', (call) => {
      void handleCallEnded(call).then(() => this.reload());
    });
    onMessage<{ data?: { type?: string } }>('alarm', (alarm) => {
      void handleAlarm(alarm).then(() => this.reload());
    });
    onMessage('networkstats-alarm', () => {
      void handleNetworkAlarm().then(() => this.reload());
    });

    void this.reload(true);
  },

  async reload(autoCheckBalance = false) {
    const sim = await inspectSim();
    if (this.destroyed) return;
    this.sim = sim;

    if (sim.state !== 'ready') {
      const [heading, detail] = NON_READY_TEXT[sim.state];
      this.$.main.setShowing(false);
      this.$.nonReady.setContent(heading);
      this.$.nonReady.setDetail(detail);
      this.$.nonReady.setShowing(true);
      return;
    }

    this.$.nonReady.setShowing(false);
    const loaded = await loadSettings(sim.iccId);
    if (this.destroyed) return;
    this.settings = loaded;

    if (loaded.fte) {
      this.$.main.setShowing(false);
      if (!this.fteShown) {
        this.fteShown = true;
        (this.$.stack as Stack).clear();
        (this.$.stack as Stack).push(
          {
            kind: 'Usage.Fte',
            iccId: sim.iccId ?? '',
            operator: sim.operator,
            onDone: 'fteFinished',
          } as never,
          this,
          false,
        );
      }
      return;
    }

    if (this.fteShown) {
      this.fteShown = false;
      (this.$.stack as Stack).clear();
    }
    this.$.main.setShowing(true);
    this.renderState();

    const usage = await queryDataUsage(sim.iccId, loaded);
    if (this.destroyed) return;
    this.snapshot = usage;
    this.renderState();

    if (autoCheckBalance && appModeOf(sim.operator, loaded) === 'PREPAID') {
      const balOutcome = await requestBalanceUpdate(sim, false);
      if (this.destroyed) return;
      if (balOutcome.status === 'error' && balOutcome.details !== 'minimum_delay') {
        this.showBalanceError(balOutcome.details);
      }
    }
  },

  fteFinished() {
    this.fteShown = false;
    (this.$.stack as Stack).clear();
    void this.reload(true);
    return true;
  },

  selectTab(which: 'left' | 'data') {
    this.activeTab = which;
    this.renderState();
  },

  tabChanged(_sender: Component, event: Record<string, unknown>) {
    const idx = Number(event['value'] ?? this.$.tabs.getSelected());
    this.activeTab = idx === 1 ? 'data' : 'left';
    this.renderState();
    return true;
  },

  renderState() {
    const sim = this.sim as SimStatus | null;
    const s = this.settings as UsageSettings | null;
    if (!sim || sim.state !== 'ready' || !s || s.fte) return;

    const mode = appModeOf(sim.operator, s);
    if (mode === 'DATA_USAGE_ONLY') {
      this.$.tabs.setShowing(false);
      this.$.balancePage.setShowing(false);
      this.$.telephonyPage.setShowing(false);
      this.$.dataPage.setShowing(true);
    } else {
      const leftName = mode === 'PREPAID' ? 'Balance' : 'Phone';
      this.$.tabs.setTabs([leftName, 'Internet']);
      const onData = this.activeTab === 'data';
      this.$.tabs.setSelected(onData ? 1 : 0);
      this.$.tabs.setShowing(true);
      this.$.balancePage.setShowing(!onData && mode === 'PREPAID');
      this.$.telephonyPage.setShowing(!onData && mode === 'POSTPAID');
      this.$.dataPage.setShowing(onData);
    }

    // Balance tab
    if (mode === 'PREPAID') {
      const bal = s.lastBalance;
      const updating = s.waitingForBalance !== null;
      this.$.creditAmount.setContent(bal ? `${bal.currency}${bal.balance.toFixed(2)}` : 'Not available');
      this.$.creditMeta.setContent(updating ? 'Updating…' : formatTimestamp(bal?.timestamp));
      const low = Boolean(bal && (bal.balance === 0 || (s.lowLimit && bal.balance < s.lowLimitThreshold)));
      this.$.creditAmount.setAttributes({ 'data-low': low ? '' : undefined } as never);
      this.$.topupBanner.setOpen(s.waitingForTopUp !== null);

      if (s.errors.BALANCE_TIMEOUT) {
        this.showBalanceError('balance_error');
        void saveSettings(sim.iccId, { errors: { ...s.errors, BALANCE_TIMEOUT: false } });
      } else if (s.errors.TOPUP_TIMEOUT) {
        this.showBalanceError('topup_timeout');
        void saveSettings(sim.iccId, { errors: { ...s.errors, TOPUP_TIMEOUT: false } });
      } else if (s.errors.INCORRECT_TOPUP_CODE) {
        void saveSettings(sim.iccId, { errors: { ...s.errors, INCORRECT_TOPUP_CODE: false } });
        this.openTopUp('incorrect_code');
      }

      this.$.topupUssdBtn.setShowing(Boolean(sim.operator?.topup?.ussdDestination));
      this.$.topupCodeBtn.setShowing(Boolean(sim.operator?.topup?.destination));
    }

    // Telephony tab
    if (mode === 'POSTPAID') {
      this.$.telephonyPeriod.setContent(formatPeriod(s.lastTelephonyReset, s.lastTelephonyActivity.timestamp));
      this.$.callsItem.setValue(`${telephonyMinutes(s.lastTelephonyActivity.calltime)} min.`);
      this.$.smsItem.setValue(`${s.lastTelephonyActivity.smscount} SMS`);
      this.$.billingItem.setShowing(s.trackingPeriod !== 'never' && Boolean(s.nextReset));
      if (s.nextReset) this.$.billingItem.setValue(shortDate(s.nextReset));
    }

    // Internet tab
    const snap = this.snapshot as DataUsageSnapshot | null;
    const mobileTotal = snap?.mobile.total ?? s.lastDataUsage.mobileTotal;
    const wifiTotal = snap?.wifi.total ?? s.lastDataUsage.wifiTotal;
    this.$.mobileToggle.setChecked(s.isMobileChartVisible);
    this.$.mobileToggle.setDetail(formatBytes(mobileTotal));
    this.$.wifiToggle.setChecked(s.isWifiChartVisible);
    this.$.wifiToggle.setDetail(formatBytes(wifiTotal));

    const chartModel: ChartModel = {
      start: snap?.start ?? s.lastDataUsage.start,
      end: snap?.end ?? s.lastDataUsage.end,
      showMobile: s.isMobileChartVisible,
      showWifi: s.isWifiChartVisible,
      limitEnabled: s.dataLimit,
      limitBytes: dataLimitBytes(s.dataLimitValue, s.dataLimitUnit),
      mobileTotal,
      wifiTotal,
      mobileSamples: snap?.mobile.samples ?? [],
      wifiSamples: snap?.wifi.samples ?? [],
    };
    this.$.chart.set('model', chartModel);

    const appEntries = snap?.mobile.apps ?? [];
    this.$.noAppsNote.setShowing(mobileTotal === 0 && appEntries.length === 0);
    this.$.appList.setShowing(appEntries.length > 0);
    this.$.appList.setItems(appEntries);
  },

  showBalanceError(code: string) {
    const msg = BALANCE_ERRORS[code];
    if (!msg) return;
    this.$.balanceError.setContent(msg);
    this.$.balanceError.setOpen(true);
  },

  async updateBalanceTapped() {
    const sim = await inspectSim();
    this.sim = sim;
    this.$.updateBtn.setDisabled(true);
    this.$.balanceError.setOpen(false);
    const outcome = await requestBalanceUpdate(sim, true);
    if (this.destroyed) return true;
    this.$.updateBtn.setDisabled(false);
    if (outcome.status === 'error') {
      this.showBalanceError(outcome.details);
    } else {
      this.settings = await loadSettings(sim.iccId);
      this.renderState();
    }
    return true;
  },

  topupUssdTapped() {
    const sim = this.sim as SimStatus | null;
    const ussd = sim?.operator?.topup?.ussdDestination;
    if (ussd) {
      void activity('dial', { type: 'webtelephony/number', number: ussd }).catch(() => undefined);
    }
    return true;
  },

  topupCodeTapped() {
    this.openTopUp('');
    return true;
  },

  openTopUp(initialError: string) {
    (this.$.stack as Stack).push(
      {
        kind: 'Usage.TopUp',
        initialError,
        onSent: 'topUpSent',
      } as never,
      this,
    );
  },

  async topUpSent() {
    const sim = this.sim as SimStatus | null;
    this.settings = await loadSettings(sim?.iccId);
    this.renderState();
    this.$.toast.say('Your top-up is being processed.');
    return true;
  },

  async mobileToggleChanged() {
    const sim = this.sim as SimStatus | null;
    const checked = this.$.mobileToggle.getChecked();
    this.settings = await saveSettings(sim?.iccId, { isMobileChartVisible: checked });
    this.renderState();
    return true;
  },

  async wifiToggleChanged() {
    const sim = this.sim as SimStatus | null;
    const checked = this.$.wifiToggle.getChecked();
    this.settings = await saveSettings(sim?.iccId, { isWifiChartVisible: checked });
    this.renderState();
    return true;
  },

  appRowTapped(sender: Component) {
    const entry = sender.get('item') as AppUsageEntry | null;
    const s = this.settings as UsageSettings | null;
    const snap = this.snapshot as DataUsageSnapshot | null;
    if (!entry || entry.isSystem || !s) return true;

    const amount = formatBytes(entry.total);
    const summary =
      s.trackingPeriod === 'weekly'
        ? `${amount} of data used this week`
        : s.trackingPeriod === 'monthly'
          ? `${amount} of data used this month`
          : `${amount} of data used since ${longDate(snap?.start ?? s.lastDataUsage.start)}`;

    const appChart: ChartModel = {
      start: snap?.start ?? s.lastDataUsage.start,
      end: snap?.end ?? s.lastDataUsage.end,
      showMobile: true,
      showWifi: false,
      limitEnabled: s.dataLimit,
      limitBytes: dataLimitBytes(s.dataLimitValue, s.dataLimitUnit),
      mobileTotal: entry.total,
      wifiTotal: 0,
      mobileSamples: entry.samples,
      wifiSamples: [],
    };

    (this.$.stack as Stack).push(
      {
        kind: 'Usage.AppDetail',
        entry,
        chart: appChart,
        summary,
      } as never,
      this,
    );
    return true;
  },

  openSettings() {
    const sim = this.sim as SimStatus | null;
    const snap = this.snapshot as DataUsageSnapshot | null;
    const s = this.settings as UsageSettings | null;
    (this.$.stack as Stack).push(
      {
        kind: 'Usage.Settings',
        iccId: sim?.iccId ?? '',
        operator: sim?.operator ?? null,
        mobileTotal: snap?.mobile.total ?? s?.lastDataUsage.mobileTotal ?? 0,
        wifiTotal: snap?.wifi.total ?? s?.lastDataUsage.wifiTotal ?? 0,
        onChanged: 'settingsUpdated',
      } as never,
      this,
    );
    return true;
  },

  settingsUpdated() {
    void this.reload(false);
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
