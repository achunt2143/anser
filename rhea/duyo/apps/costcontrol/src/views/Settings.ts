import { view } from '@duyojs/duyo';

import { formatBytes, formatPeriod, formatTimestamp, telephonyMinutes, type TrackingPeriod } from '../format.js';
import type { OperatorConfig } from '../operators.js';
import { appModeOf, availableNetworks, checkBalanceThresholds, resetDataUsage, resetTelephonyCounters } from '../service.js';
import { applyResetSchedule, loadSettings, saveSettings, syncNetworkLimitAlarm, type PlanType, type UsageSettings } from '../store.js';
import spec from './Settings.view.json';
import type { CodeBehind } from './Settings.view.gen.js';

const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

export default view(spec, {
  create() {
    this.inherited();
    this.pendingReset = '' as '' | 'telephony' | 'mobile' | 'wifi' | 'all';
    this.$.monthdaySelect.setOptions(MONTH_DAYS);
    void this.refresh();
  },
  async refresh() {
    const iccId = (this['iccId'] as string) || null;
    const operator = this['operator'] as OperatorConfig | null;
    const s = await loadSettings(iccId);
    if (this.destroyed) return;
    this.current = s;
    const mode = appModeOf(operator, s);

    this.$.planSelect.setShowing(mode !== 'DATA_USAGE_ONLY');
    this.$.planSelect.setValue(s.plantype);
    this.$.telephonyGroup.setShowing(mode === 'POSTPAID');
    this.$.balanceGroup.setShowing(mode === 'PREPAID');
    this.$.reportHead.setShowing(mode !== 'PREPAID');
    this.$.reportHead.setContent(mode === 'POSTPAID' ? 'Phone and Internet data report' : 'Internet data report');

    const mins = telephonyMinutes(s.lastTelephonyActivity.calltime);
    this.$.telephonySummary.setContent(`${mins} min. · ${s.lastTelephonyActivity.smscount} SMS`);
    this.$.telephonySummary.setDetail(formatPeriod(s.lastTelephonyReset, s.lastTelephonyActivity.timestamp));

    const bal = s.lastBalance;
    this.$.balanceSummary.setContent(bal ? `${bal.currency}${bal.balance.toFixed(2)}` : 'Not available');
    this.$.balanceSummary.setDetail(formatTimestamp(bal?.timestamp));
    this.$.lowLimitSwitch.setValue(s.lowLimit);
    this.$.lowLimitField.setLabel(operator ? `When balance is below (${operator.currency})` : 'When balance is below');
    this.$.lowLimitField.setValue(String(s.lowLimitThreshold || operator?.defaultLowLimit || 3));
    this.$.lowLimitField.setDisabled(!s.lowLimit);

    const mobileBytes = Number(this['mobileTotal']) || s.lastDataUsage.mobileTotal;
    const wifiBytes = Number(this['wifiTotal']) || s.lastDataUsage.wifiTotal;
    this.$.dataSummary.setContent(`${formatBytes(mobileBytes)} mobile · ${formatBytes(wifiBytes)} Wi-Fi`);
    this.$.dataSummary.setDetail(formatPeriod(s.lastCompleteDataReset, s.lastDataUsage.timestamp));

    this.$.dataLimitSwitch.setValue(s.dataLimit);
    this.$.dataLimitField.setValue(String(s.dataLimitValue));
    this.$.dataLimitField.setDisabled(!s.dataLimit);
    this.$.dataLimitUnit.setValue(s.dataLimitUnit);

    this.$.periodSelect.setValue(s.trackingPeriod);
    this.$.monthdaySelect.setShowing(s.trackingPeriod === 'monthly');
    this.$.weekdaySelect.setShowing(s.trackingPeriod === 'weekly');
    if (s.trackingPeriod === 'weekly') this.$.weekdaySelect.setValue(String(s.resetTime));
    else this.$.monthdaySelect.setValue(String(Math.min(31, Math.max(1, s.resetTime || 1))));
    this.validateDone();
  },
  validateDone() {
    const operator = this['operator'] as OperatorConfig | null;
    const s = this.current as UsageSettings | undefined;
    if (!s || appModeOf(operator, s) !== 'PREPAID' || !this.$.lowLimitSwitch.getValue()) {
      this.$.done.setDisabled(false);
      return;
    }
    const val = Number(this.$.lowLimitField.getValue());
    this.$.done.setDisabled(!(Number.isFinite(val) && val > 0));
  },
  async planChanged() {
    const iccId = (this['iccId'] as string) || null;
    const plantype = (this.$.planSelect.getValue() === 'prepaid' ? 'prepaid' : 'postpaid') as PlanType;
    await saveSettings(iccId, { plantype });
    await this.refresh();
    this.doChanged({});
    return true;
  },
  async lowLimitChanged() {
    const iccId = (this['iccId'] as string) || null;
    const lowLimit = this.$.lowLimitSwitch.getValue();
    this.$.lowLimitField.setDisabled(!lowLimit);
    const updated = await saveSettings(iccId, { lowLimit });
    this.current = updated;
    if (lowLimit && updated.lastBalance) await checkBalanceThresholds(iccId, updated.lastBalance, updated);
    this.validateDone();
    this.doChanged({});
    return true;
  },
  async lowThresholdTyped() {
    const iccId = (this['iccId'] as string) || null;
    this.validateDone();
    const n = Number(this.$.lowLimitField.getValue());
    if (Number.isFinite(n) && n > 0) {
      const updated = await saveSettings(iccId, { lowLimitThreshold: n, lowLimitNotified: false });
      this.current = updated;
      if (updated.lowLimit && updated.lastBalance) await checkBalanceThresholds(iccId, updated.lastBalance, updated);
      this.doChanged({});
    }
    return true;
  },
  async dataLimitSwitched() {
    const iccId = (this['iccId'] as string) || null;
    const dataLimit = this.$.dataLimitSwitch.getValue();
    this.$.dataLimitField.setDisabled(!dataLimit);
    const updated = await saveSettings(iccId, { dataLimit, dataUsageNotified: false });
    this.current = updated;
    const { mobile } = await availableNetworks(iccId);
    await syncNetworkLimitAlarm(mobile, updated);
    this.doChanged({});
    return true;
  },
  async dataLimitTyped() {
    const iccId = (this['iccId'] as string) || null;
    const n = Number(this.$.dataLimitField.getValue());
    if (Number.isFinite(n) && n > 0) {
      const updated = await saveSettings(iccId, { dataLimitValue: n, dataUsageNotified: false });
      this.current = updated;
      const { mobile } = await availableNetworks(iccId);
      await syncNetworkLimitAlarm(mobile, updated);
      this.doChanged({});
    }
    return true;
  },
  async dataLimitUnitChanged() {
    const iccId = (this['iccId'] as string) || null;
    const dataLimitUnit = (this.$.dataLimitUnit.getValue() === 'MB' ? 'MB' : 'GB') as 'MB' | 'GB';
    const updated = await saveSettings(iccId, { dataLimitUnit, dataUsageNotified: false });
    this.current = updated;
    const { mobile } = await availableNetworks(iccId);
    await syncNetworkLimitAlarm(mobile, updated);
    this.doChanged({});
    return true;
  },
  async periodChanged() {
    const iccId = (this['iccId'] as string) || null;
    const period = (String(this.$.periodSelect.getValue() ?? 'monthly') || 'monthly') as TrackingPeriod;
    const now = new Date();
    const defaultDay = period === 'weekly' ? now.getDay() : now.getDate();
    this.$.monthdaySelect.setShowing(period === 'monthly');
    this.$.weekdaySelect.setShowing(period === 'weekly');
    if (period === 'weekly') this.$.weekdaySelect.setValue(String(defaultDay));
    else if (period === 'monthly') this.$.monthdaySelect.setValue(String(defaultDay));
    await applyResetSchedule(iccId, period, defaultDay);
    this.doChanged({});
    return true;
  },
  async resetDayChanged() {
    const iccId = (this['iccId'] as string) || null;
    const period = (String(this.$.periodSelect.getValue() ?? 'monthly') || 'monthly') as TrackingPeriod;
    const day =
      period === 'weekly'
        ? Number(this.$.weekdaySelect.getValue() ?? 1)
        : Number(this.$.monthdaySelect.getValue() ?? 1);
    await applyResetSchedule(iccId, period, day);
    this.doChanged({});
    return true;
  },
  askResetTelephony() {
    this.pendingReset = 'telephony';
    this.$.confirmDialog.setContent('All current data will be deleted. Are you sure you want to reset?');
    this.$.confirmDialog.setOpen(true);
    return true;
  },
  openResetDataMenu() {
    const s = this.current as UsageSettings | undefined;
    const mobileBytes = Number(this['mobileTotal']) || s?.lastDataUsage.mobileTotal || 0;
    const wifiBytes = Number(this['wifiTotal']) || s?.lastDataUsage.wifiTotal || 0;
    const options: Array<{ value: string; label: string; danger?: boolean }> = [];
    if (mobileBytes > 0) options.push({ value: 'mobile', label: 'Reset mobile usage' });
    if (wifiBytes > 0) options.push({ value: 'wifi', label: 'Reset Wi-Fi usage' });
    options.push({ value: 'all', label: 'Reset mobile & Wi-Fi data', danger: true });
    this.$.resetMenu.setOptions(options);
    this.$.resetMenu.setOpen(true);
    return true;
  },
  resetModeChosen(_sender, event) {
    const which = String(event['value']) as 'mobile' | 'wifi' | 'all';
    this.pendingReset = which;
    const s = this.current as UsageSettings | undefined;
    const mobileText = formatBytes(Number(this['mobileTotal']) || s?.lastDataUsage.mobileTotal || 0);
    const wifiText = formatBytes(Number(this['wifiTotal']) || s?.lastDataUsage.wifiTotal || 0);
    const message =
      which === 'wifi'
        ? `Your current Wi-Fi data usage is ${wifiText}. Clear it all?`
        : which === 'mobile'
          ? `Your current mobile data usage is ${mobileText}. Clear it all?`
          : `Your current data usages are ${mobileText} on mobile, ${wifiText} on Wi-Fi. Clear it all?`;
    this.$.confirmDialog.setContent(message);
    this.$.confirmDialog.setOpen(true);
    return true;
  },
  async resetConfirmed() {
    const iccId = (this['iccId'] as string) || null;
    const mode = this.pendingReset as '' | 'telephony' | 'mobile' | 'wifi' | 'all';
    this.pendingReset = '';
    if (!mode) return true;
    if (mode === 'telephony') {
      await resetTelephonyCounters(iccId);
    } else {
      await resetDataUsage(iccId, mode);
      if (mode === 'mobile' || mode === 'all') this.set('mobileTotal', 0);
      if (mode === 'wifi' || mode === 'all') this.set('wifiTotal', 0);
    }
    await this.refresh();
    this.doChanged({});
    return true;
  },
  doneTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
