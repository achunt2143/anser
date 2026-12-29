/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';

import { DAY, formatBytes, formatSmartBytes, shortDate, toMidnight } from './format.js';
import type { DailySample } from './service.js';

export interface ChartModel {
  start: number;
  end: number;
  today?: number;
  showMobile: boolean;
  showWifi: boolean;
  limitEnabled: boolean;
  limitBytes: number;
  mobileTotal: number;
  wifiTotal: number;
  mobileSamples: DailySample[];
  wifiSamples: DailySample[];
}

const WIDTH = 340;
const HEIGHT = 176;
const ORIGIN_X = 54;
const END_X = 326;
const TOP_Y = 12;
const ORIGIN_Y = 144;
const LABEL_Y = 164;

function cumulativePoints(samples: DailySample[], startMs: number, endMs: number, todayMs: number) {
  const sorted = [...samples]
    .map((s) => ({ date: toMidnight(s.date).getTime(), value: s.value }))
    .filter((s) => s.date >= startMs && s.date <= Math.min(endMs, todayMs))
    .sort((a, b) => a.date - b.date);

  const points: Array<{ date: number; total: number }> = [{ date: startMs, total: 0 }];
  let running = 0;
  for (const sample of sorted) {
    running += sample.value;
    if (points.at(-1)?.date === sample.date) points[points.length - 1]!.total = running;
    else points.push({ date: sample.date, total: running });
  }
  if (points.at(-1)!.date < Math.min(todayMs, endMs) && running > 0) {
    points.push({ date: Math.min(todayMs, endMs), total: running });
  }
  return points;
}

function UsageChart({ model }: { model: ChartModel | null }) {
  if (!model) return <div className="usage-chart" role="img" aria-label="Data usage chart" />;

  const startMs = toMidnight(model.start).getTime();
  const rawEnd = toMidnight(model.end).getTime();
  const endMs = Math.max(startMs + DAY, rawEnd);
  const todayMs = toMidnight(model.today ?? Date.now()).getTime();
  const xSpan = Math.max(DAY, endMs - startMs);
  const plotW = END_X - ORIGIN_X;
  const plotH = ORIGIN_Y - TOP_Y;

  const maxData = Math.max(
    1_000_000,
    model.limitEnabled && model.limitBytes > 0 ? model.limitBytes : 0,
    model.mobileTotal,
    model.wifiTotal,
  );
  const yUpper = maxData * 1.2;

  const toX = (ms: number) => ORIGIN_X + Math.min(1, Math.max(0, (ms - startMs) / xSpan)) * plotW;
  const toY = (bytes: number) => ORIGIN_Y - Math.min(1, Math.max(0, bytes / yUpper)) * plotH;

  const yTicks = [0, maxData / 2, maxData];
  const dayCount = Math.min(31, Math.max(1, Math.round(xSpan / DAY)));
  const todayX = toX(todayMs);
  const showToday = todayMs >= startMs && todayMs <= endMs;

  const startText = shortDate(startMs);
  const endText = shortDate(endMs);
  const todayText = shortDate(todayMs);
  const hideStart = showToday && todayX - ORIGIN_X < 46;
  const hideEnd = showToday && END_X - todayX < 46;

  const displayLimit = model.limitEnabled && model.showMobile && model.limitBytes > 0;
  const limitY = toY(model.limitBytes);
  const warnBytes = model.limitBytes * 0.8;
  const warnY = toY(warnBytes);

  const renderCurve = (samples: DailySample[], kind: 'mobile' | 'wifi') => {
    const pts = cumulativePoints(samples, startMs, endMs, todayMs);
    if (pts.length < 2) return null;
    const coords = pts.map((p) => [toX(p.date), toY(p.total)] as const);
    const line = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const firstX = coords[0]![0];
    const last = coords.at(-1)!;
    const area = `${line} L${last[0].toFixed(1)} ${ORIGIN_Y} L${firstX.toFixed(1)} ${ORIGIN_Y} Z`;
    return (
      <g className={`usage-curve-${kind}`}>
        <path className="usage-area" d={area} />
        <path className="usage-stroke" d={line} />
        <circle className="usage-dot" cx={last[0]} cy={last[1]} r={3.5} />
      </g>
    );
  };

  const summaryParts = [`From ${startText} to ${endText}`, `Today is ${todayText}`];
  if (displayLimit) {
    summaryParts.push(`Limit of ${formatSmartBytes(model.limitBytes)}`);
    if (model.mobileTotal > model.limitBytes) {
      summaryParts.push(`Exceeded by ${formatBytes(model.mobileTotal - model.limitBytes)}`);
    } else if (model.mobileTotal > warnBytes) {
      summaryParts.push(`${formatBytes(model.limitBytes - model.mobileTotal)} left`);
    }
  }

  return (
    <div className="usage-chart" role="img" aria-label={summaryParts.join('. ')}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
        <rect className="usage-plot-bg" x={ORIGIN_X} y={TOP_Y} width={plotW} height={plotH} />
        {Array.from({ length: dayCount + 1 }, (_, i) => {
          const x = ORIGIN_X + (i / dayCount) * plotW;
          return <line key={`vx-${i}`} className="usage-grid-v" x1={x} y1={TOP_Y} x2={x} y2={ORIGIN_Y} />;
        })}
        {yTicks.map((val, i) => {
          const y = toY(val);
          return (
            <g key={`hy-${i}`}>
              <line className="usage-grid-h" x1={ORIGIN_X} y1={y} x2={END_X} y2={y} />
              <text className="usage-axis-y" x={ORIGIN_X - 6} y={i === 0 ? y - 2 : y + 4}>
                {formatSmartBytes(val, i === 0 ? 0 : -1)}
              </text>
            </g>
          );
        })}

        {displayLimit && model.mobileTotal > warnBytes && model.mobileTotal <= model.limitBytes && (
          <rect className="usage-warn-band" x={ORIGIN_X} y={limitY} width={plotW} height={Math.max(1, warnY - limitY)} />
        )}
        {displayLimit && model.mobileTotal > model.limitBytes && (
          <rect className="usage-over-band" x={ORIGIN_X} y={TOP_Y} width={plotW} height={Math.max(1, limitY - TOP_Y)} />
        )}

        {model.showWifi && renderCurve(model.wifiSamples, 'wifi')}
        {model.showMobile && renderCurve(model.mobileSamples, 'mobile')}

        {displayLimit && (
          <line className="usage-limit-line" x1={ORIGIN_X} y1={limitY} x2={END_X} y2={limitY} strokeDasharray="8 5" />
        )}

        {!hideStart && (
          <text className="usage-axis-x" x={ORIGIN_X} y={LABEL_Y} textAnchor="start">
            {startText}
          </text>
        )}
        {showToday && (
          <text className="usage-axis-today" x={todayX} y={LABEL_Y} textAnchor={todayX > END_X - 24 ? 'end' : 'middle'}>
            {todayText}
          </text>
        )}
        {!hideEnd && (
          <text className="usage-axis-x" x={END_X} y={LABEL_Y} textAnchor="end">
            {endText}
          </text>
        )}
      </svg>
    </div>
  );
}

export const usagePack = createPack('usage', [
  adapt({
    name: 'Usage.Chart',
    component: UsageChart,
    published: { model: null },
    props: (node) => ({ model: node.model as ChartModel | null }),
  }),
]);
