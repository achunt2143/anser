import { view } from '@duyojs/duyo';

import type { TrackingPeriod } from '../format.js';
import type { OperatorConfig } from '../operators.js';
import { availableNetworks } from '../service.js';
import { applyResetSchedule, saveSettings, syncNetworkLimitAlarm, type PlanType } from '../store.js';
import spec from './Fte.view.json';
import type { CodeBehind } from './Fte.view.gen.js';

const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

export default view(spec, {
  create() {
    this.inherited();
    this.step = 0;
    const operator = this['operator'] as OperatorConfig | null;
    this.$.fteMonthday.setOptions(MONTH_DAYS);
    this.$.welcomeNote.setContent(
      operator
        ? 'Save money by keeping track of your phone and internet usage.'
        : 'Save money by keeping track of your internet usage.',
    );
    if (operator) {
      this.$.fteLowInput.setLabel(`When balance is below (${operator.currency})`);
      this.$.fteLowInput.setValue(String(operator.defaultLowLimit ?? 3));
      this.$.fteLimitValue.setValue('40');
      this.$.fteLimitUnit.setValue('MB');
    }
    this.draw();
  },
  track(): string[] {
    const operator = this['operator'] as OperatorConfig | null;
    if (!operator) return ['welcome', 'report'];
    const plan = (this.$.planChoice.getValue() || 'prepaid') as PlanType;
    return plan === 'prepaid' ? ['welcome', 'plan', 'low', 'report'] : ['welcome', 'plan', 'report'];
  },
  draw() {
    const steps = this.track();
    const index = Math.min(this.step as number, steps.length - 1);
    this.step = index;
    const current = steps[index]!;
    const titles: Record<string, string> = {
      welcome: 'Welcome',
      plan: 'Type of Contract',
      low: 'Low Balance Alert',
      report: 'Data Report and Alert',
    };
    this.$.header.setContent(titles[current] ?? 'Welcome');
    this.$.header.setAction(index > 0 ? 'back' : '');
    this.$.next.setContent(index === steps.length - 1 ? 'Let’s go!' : 'Next');
    this.$.welcomeStep.setShowing(current === 'welcome');
    this.$.planStep.setShowing(current === 'plan');
    this.$.lowBalanceStep.setShowing(current === 'low');
    this.$.reportStep.setShowing(current === 'report');

    if (current === 'low' && this.$.fteLowSwitch.getValue()) {
      const n = Number(this.$.fteLowInput.getValue());
      this.$.next.setDisabled(!(Number.isFinite(n) && n > 0));
    } else {
      this.$.next.setDisabled(false);
    }
  },
  planChanged() {
    const plan = this.$.planChoice.getValue() as PlanType;
    if (plan === 'prepaid') {
      this.$.fteLimitValue.setValue('40');
      this.$.fteLimitUnit.setValue('MB');
    } else {
      this.$.fteLimitValue.setValue('2');
      this.$.fteLimitUnit.setValue('GB');
    }
    return true;
  },
  lowSwitchChanged() {
    this.$.fteLowInput.setDisabled(!this.$.fteLowSwitch.getValue());
    this.draw();
    return true;
  },
  lowInputTyped() {
    this.draw();
    return true;
  },
  periodChanged() {
    const period = String(this.$.ftePeriod.getValue() ?? 'monthly');
    this.$.fteMonthday.setShowing(period === 'monthly');
    this.$.fteWeekday.setShowing(period === 'weekly');
    return true;
  },
  limitSwitchChanged() {
    this.$.fteLimitValue.setDisabled(!this.$.fteLimitSwitch.getValue());
    return true;
  },
  backTapped() {
    if ((this.step as number) > 0) {
      this.step = (this.step as number) - 1;
      this.draw();
    }
    return true;
  },
  async nextTapped() {
    const steps = this.track();
    if ((this.step as number) < steps.length - 1) {
      this.step = (this.step as number) + 1;
      this.draw();
      return true;
    }

    this.$.next.setDisabled(true);
    const iccId = (this['iccId'] as string) || null;
    const operator = this['operator'] as OperatorConfig | null;
    const plantype = (operator ? this.$.planChoice.getValue() || 'prepaid' : 'postpaid') as PlanType;
    const period = (String(this.$.ftePeriod.getValue() ?? 'monthly') || 'monthly') as TrackingPeriod;
    const resetTime =
      period === 'weekly'
        ? Number(this.$.fteWeekday.getValue() ?? 1)
        : Number(this.$.fteMonthday.getValue() ?? 1);
    const dataLimit = this.$.fteLimitSwitch.getValue();
    const dataLimitValue = Math.max(1, Number(this.$.fteLimitValue.getValue()) || 1);
    const dataLimitUnit = (this.$.fteLimitUnit.getValue() === 'MB' ? 'MB' : 'GB') as 'MB' | 'GB';
    const lowLimit = Boolean(operator && plantype === 'prepaid' && this.$.fteLowSwitch.getValue());
    const lowLimitThreshold = Math.max(0, Number(this.$.fteLowInput.getValue()) || 0);

    await saveSettings(iccId, {
      fte: false,
      plantype,
      dataLimit,
      dataLimitValue,
      dataLimitUnit,
      lowLimit,
      lowLimitThreshold,
    });
    const updated = await applyResetSchedule(iccId, period, resetTime);
    const { mobile } = await availableNetworks(iccId);
    await syncNetworkLimitAlarm(mobile, updated);
    this.doDone({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
