import { activity, onShown, settings } from '#kit';
import { view } from '@duyojs/duyo';

import { dataLimitBytes, formatBytes, formatTimestamp, telephonyMinutes } from '../format.js';
import { appModeOf, inspectSim, queryDataUsage, type SimReadyState, type SimStatus } from '../service.js';
import { loadSettings, onUsageSettingsChanged } from '../store.js';
import spec from './Widget.view.json';
import type { CodeBehind } from './Widget.view.gen.js';

const WIDGET_ERRORS: Record<Exclude<SimReadyState, 'ready'>, [string, string]> = {
  airplane: ['Airplane Mode', 'Please, turn off airplane mode to enable Usage.'],
  absent: ['No SIM card', 'Insert a SIM card to enable Usage.'],
  locked: ['Locked SIM card', 'Unlock your SIM card to enable Usage.'],
  unavailable: ['No SIM card', 'Insert a SIM card to enable Usage.'],
};

export default view(spec, {
  create() {
    this.inherited();
    this.hashMark = 0;
    this.mode = 'DATA_USAGE_ONLY';
    this.isFte = false;

    const onHash = () => {
      if (location.hash.split('#')[1] === 'update') void this.refresh();
    };
    window.addEventListener('hashchange', onHash);
    this.onDestroy(() => window.removeEventListener('hashchange', onHash));
    this.onDestroy(settings.watch('airplaneMode.status', 'disabled', () => void this.refresh()));
    this.onDestroy(onUsageSettingsChanged(() => void this.refresh()));
    this.onDestroy(onShown((shown) => shown && void this.refresh()));

    void this.refresh();
  },

  async refresh() {
    const sim: SimStatus = await inspectSim();
    if (this.destroyed) return;
    if (sim.state !== 'ready') {
      const [title, detail] = WIDGET_ERRORS[sim.state];
      this.isFte = false;
      this.$.panels.setShowing(false);
      this.$.statusRow.setContent(title);
      this.$.statusRow.setDetail(detail);
      this.$.statusRow.setShowing(true);
      return;
    }

    const s = await loadSettings(sim.iccId);
    if (this.destroyed) return;
    const mode = appModeOf(sim.operator, s);
    this.mode = mode;

    if (s.fte) {
      this.isFte = true;
      this.$.panels.setShowing(false);
      this.$.statusRow.setContent(
        sim.operator ? `New ${sim.operator.provider} SIM card inserted` : 'New SIM card inserted',
      );
      this.$.statusRow.setDetail(
        sim.operator ? 'Tap to track your phone and internet usage.' : 'Tap to track your internet usage.',
      );
      this.$.statusRow.setShowing(true);
      return;
    }

    this.isFte = false;
    this.$.statusRow.setShowing(false);
    this.$.panels.setShowing(true);

    const usage = await queryDataUsage(sim.iccId, s);
    if (this.destroyed) return;
    const used = usage.mobile.total;

    if (s.dataLimit) {
      const limit = dataLimitBytes(s.dataLimitValue, s.dataLimitUnit);
      const diff = formatBytes(Math.abs(limit - used));
      this.$.dataCard.setContent(`Data Limit (${formatBytes(limit)})`);
      this.$.dataCard.setDetail(used > limit ? `${diff} over limit` : `${diff} available`);
      this.$.dataCard.setValue(formatBytes(used));
    } else {
      this.$.dataCard.setContent('Mobile usage');
      this.$.dataCard.setDetail(formatTimestamp(usage.timestamp));
      this.$.dataCard.setValue(formatBytes(used));
    }

    if (mode === 'DATA_USAGE_ONLY') {
      this.$.rightCard.setShowing(false);
    } else if (mode === 'PREPAID') {
      const bal = s.lastBalance;
      this.$.rightCard.setIcon('sim');
      this.$.rightCard.setContent('Balance');
      this.$.rightCard.setValue(bal ? `${bal.currency}${bal.balance.toFixed(2)}` : 'Not available');
      this.$.rightCard.setDetail(formatTimestamp(bal?.timestamp));
      this.$.rightCard.setShowing(true);
    } else {
      const act = s.lastTelephonyActivity;
      this.$.rightCard.setIcon('phone');
      this.$.rightCard.setContent(`${telephonyMinutes(act.calltime)} min · ${act.smscount} SMS`);
      this.$.rightCard.setValue('');
      this.$.rightCard.setDetail(formatTimestamp(act.timestamp));
      this.$.rightCard.setShowing(true);
    }

    this.hashMark = 1 - (this.hashMark as number);
    location.hash = `#updateDone#${this.hashMark}`;
  },

  statusTapped() {
    if (this.isFte) void activity('costcontrol/balance', {}).catch(() => undefined);
    return true;
  },

  openDataTab() {
    void activity('costcontrol/data_usage', {}).catch(() => undefined);
    return true;
  },

  openRightTab() {
    const target = this.mode === 'PREPAID' ? 'costcontrol/balance' : 'costcontrol/telephony';
    void activity(target, {}).catch(() => undefined);
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
