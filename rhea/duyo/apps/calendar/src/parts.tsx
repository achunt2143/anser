/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { Glyph } from '@duyojs/duyo/rhea';
import { hour12, onShown, onTimeChange, timeText } from '#kit';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';

import { addDays, addMonths, dayOf, daysBetween, longDay, sameDay, sideBySide, timesOn, weeksOf, whenText, type Occurrence } from './model.js';
import { useSideways } from './sideways.js';

/** What no other app has: the month, the days with their hours, and the list of one day. */

/** An occurrence with the colour of its calendar. */
export type Coloured = Occurrence & { colour: string };

const NAMELESS = 'Untitled event';
const colour = (of: Coloured) => ({ '--colour': of.colour }) as CSSProperties;

/** Today, which becomes another day at midnight, and the time in it, each minute while it is shown. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      clearTimeout(timer);
      setNow(new Date());
      if (document.visibilityState !== 'hidden') timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
    };
    tick();
    const stops = [onShown(tick), onTimeChange(tick)];
    return () => {
      clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, []);
  return now;
}

// ---- Month -----------------------------------------------------------------------------------------------------------

interface GridProps {
  selected: Date;
  /** The colours of what there is on a day, by the day's own moment. */
  marks: Map<number, string[]>;
  onSelect: (day: Date) => void;
}

function Weeks({ month, selected, marks, today, near, onSelect }: { month: Date; today: Date; near: boolean } & GridProps) {
  return (
    <div className="calendar-weeks" role="rowgroup" aria-hidden={!near || undefined}>
      {weeksOf(month).map((week) => (
        <div key={week.getTime()} role="row">
          {Array.from({ length: 7 }, (_, at) => {
            const day = addDays(week, at);
            const own = day.getMonth() === month.getMonth();
            const dots = marks.get(day.getTime()) ?? [];
            const chosen = near && own && sameDay(day, selected);
            const events = dots.length ? `, ${dots.length} ${dots.length === 1 ? 'event' : 'events'}` : '';
            return (
              <button
                key={at}
                type="button"
                role="gridcell"
                className="calendar-date"
                tabIndex={chosen ? 0 : -1}
                aria-label={`${longDay(day)}${events}`}
                aria-selected={chosen}
                aria-current={sameDay(day, today) ? 'date' : undefined}
                data-other={own ? undefined : ''}
                onClick={() => onSelect(day)}
              >
                <span>{day.getDate()}</span>
                <i>
                  {dots.slice(0, 3).map((one, index) => (
                    <b key={index} style={{ background: one }} />
                  ))}
                </i>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Month({ selected, marks, onSelect }: GridProps) {
  const today = dayOf(useNow());
  const first = new Date(selected.getFullYear(), selected.getMonth(), 1);
  const { box, handlers } = useSideways({ steps: 1, page: 1, key: first.getTime(), moved: (months) => onSelect(monthFrom(first, months, today)) });
  const keys: Record<string, (day: Date) => Date> = {
    ArrowLeft: (day) => addDays(day, -1),
    ArrowRight: (day) => addDays(day, 1),
    ArrowUp: (day) => addDays(day, -7),
    ArrowDown: (day) => addDays(day, 7),
    PageUp: (day) => addMonths(day, -1),
    PageDown: (day) => addMonths(day, 1),
  };
  const key = (event: KeyboardEvent) => {
    const to = keys[event.key]?.(selected);
    if (!to) return;
    event.preventDefault();
    onSelect(to);
  };
  // The days are other elements after a key took them away; the one that is selected goes on having the keys.
  useEffect(() => {
    if (box.current?.contains(document.activeElement)) box.current.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
  }, [selected.getTime()]);
  return (
    <div className="calendar-month" role="grid" aria-label="Month" onKeyDown={key}>
      <div className="calendar-weekdays" role="row">
        {Array.from({ length: 7 }, (_, at) => addDays(weeksOf(first)[0]!, at)).map((day) => (
          <span key={day.getDay()} role="columnheader" aria-label={day.toLocaleDateString(undefined, { weekday: 'long' })}>
            {day.toLocaleDateString(undefined, { weekday: 'short' })}
          </span>
        ))}
      </div>
      <div className="calendar-window" ref={box} style={{ '--weeks': weeksOf(first).length } as CSSProperties} {...handlers}>
        <div className="calendar-track" style={{ '--pages': 3 } as CSSProperties}>
          {[-1, 0, 1].map((step) => {
            const month = addMonths(first, step);
            return <Weeks key={month.getTime()} {...{ month, selected, marks, today, onSelect }} near={step === 0} />;
          })}
        </div>
      </div>
    </div>
  );
}
/** Another month begins with its first day, this one with today. */
export const monthFrom = (first: Date, months: number, today: Date): Date => {
  const month = addMonths(first, months);
  return month.getMonth() === today.getMonth() && month.getFullYear() === today.getFullYear() ? today : month;
};

// ---- One day as a list -----------------------------------------------------------------------------------------------

function Agenda({ day, items, onOpen }: { day: Date; items: Coloured[]; onOpen: (of: Coloured) => void }) {
  useNow(); // How the time is written may change.
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => void (list.current!.scrollTop = 0), [day.getTime()]);
  return (
    <div className="calendar-agenda" ref={list}>
      {items.length === 0 && <p className="calendar-nothing">No Events</p>}
      {items.map((item) => {
        const [from, to] = timesOn(day, item);
        return (
          <button key={item.key} type="button" className="calendar-line" style={colour(item)} onClick={() => onOpen(item)}>
            <span className="calendar-times">
              <b>{from}</b>
              {to}
            </span>
            <span className="calendar-what">
              <b>{item.title || NAMELESS}</b>
              {item.place}
            </span>
            {item.reminders.length > 0 && (
              <span role="img" aria-label="Reminder" className="calendar-bell">
                <Glyph name="bell" size={18} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ---- Days with their hours ----------------------------------------------------------------------------------------------

/** The height of an hour, and the least time that is drawn, so that there is something to touch. */
const HOUR_HEIGHT = 56;
const LEAST = 25;

interface DaysProps {
  first: Date;
  count: number;
  items: Coloured[];
  /** Another number: go where the day begins. */
  again: number;
  onOpen: (of: Coloured) => void;
  /** Where nothing is, a second tap makes something: at an hour, or for the whole day. */
  onNew: (day: Date, hour: number | null) => void;
  onMove: (days: number) => void;
  onDay: (day: Date) => void;
}
type Slot = { day: number; hour: number | null };

const minuteOf = (moment: number) => {
  const at = new Date(moment);
  return at.getHours() * 60 + at.getMinutes();
};
const wide = (one: Coloured) => one.allDay;

function Column({ day, items, slot, now, onSlot, onOpen, onNew }: { day: Date; items: Coloured[]; slot: Slot | null; now: Date; onSlot: (slot: Slot | null) => void } & Pick<DaysProps, 'onOpen' | 'onNew'>) {
  const next = addDays(day, 1).getTime();
  const own = items
    .filter((one) => !wide(one) && one.start < next && (one.end > day.getTime() || one.start >= day.getTime()))
    .map((one) => {
      const start = one.start < day.getTime() ? 0 : minuteOf(one.start);
      return { one, start, end: Math.max(start + LEAST, one.end >= next ? 24 * 60 : minuteOf(one.end)) };
    });
  return (
    <div
      className="calendar-column"
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const hour = Math.max(0, Math.min(23, Math.floor((event.clientY - event.currentTarget.getBoundingClientRect().top) / HOUR_HEIGHT)));
        onSlot({ day: day.getTime(), hour });
      }}
    >
      {slot?.day === day.getTime() && slot.hour !== null && (
        <button type="button" className="calendar-slot" style={{ top: slot.hour * HOUR_HEIGHT, height: HOUR_HEIGHT }} aria-label={`New event, ${longDay(day)}, ${timeText(new Date(day.getFullYear(), day.getMonth(), day.getDate(), slot.hour))}`} onClick={() => onNew(day, slot.hour)}>
          <Glyph name="plus" size={20} />
        </button>
      )}
      {sideBySide(own).map(({ item: { one, start, end }, column, columns }) => (
        <button
          key={one.key}
          type="button"
          className="calendar-block"
          aria-label={`${one.title || NAMELESS}, ${whenText(one)}${one.place ? `, ${one.place}` : ''}`}
          data-narrow={columns > 1 ? '' : undefined}
          style={{ ...colour(one), top: (start / 60) * HOUR_HEIGHT, height: ((Math.min(end, 24 * 60) - start) / 60) * HOUR_HEIGHT - 2, left: `${(column / columns) * 100}%`, width: `calc(${100 / columns}% - 2px)` }}
          onClick={() => onOpen(one)}
        >
          <b>{one.title || NAMELESS}</b>
          <span>{one.place}</span>
        </button>
      ))}
      {sameDay(day, now) && <span className="calendar-now" style={{ top: (minuteOf(now.getTime()) / 60) * HOUR_HEIGHT }} />}
    </div>
  );
}

function Days({ first, count, items, again, onOpen, onNew, onMove, onDay }: DaysProps) {
  const now = useNow();
  const [slot, setSlot] = useState<Slot | null>(null);
  const hours = useRef<HTMLDivElement>(null);
  const { box, handlers } = useSideways({ steps: count, page: count, key: first.getTime(), moved: onMove });
  useEffect(() => setSlot(null), [first.getTime(), count]);
  // It begins an hour before now, or with the working day.
  useLayoutEffect(() => {
    const here = daysBetween(first, now);
    hours.current!.scrollTop = (here >= 0 && here < count ? Math.max(0, now.getHours() - 1) : 8) * HOUR_HEIGHT;
  }, [again, count]);
  const days = useMemo(() => Array.from({ length: count * 3 }, (_, at) => addDays(first, at - count)), [first.getTime(), count]);
  const half = hour12();
  const near = (at: number) => at >= count && at < 2 * count;
  const track = { '--pages': 3, '--days': days.length } as CSSProperties;
  return (
    <div className="calendar-days" data-count={count} ref={box} {...handlers}>
      <div className="calendar-top">
        <span className="calendar-side" />
        <div className="calendar-window">
          <div className="calendar-track" style={track}>
            {days.map((day, at) => {
              const own = items.filter((one) => wide(one) && one.start < addDays(day, 1).getTime() && one.end > day.getTime());
              const chosen = slot?.day === day.getTime() && slot.hour === null;
              return (
                <div key={day.getTime()} className="calendar-head" aria-hidden={!near(at) || undefined}>
                  {count > 1 && (
                    <button type="button" className="calendar-day-name" aria-label={longDay(day)} aria-current={sameDay(day, now) ? 'date' : undefined} onClick={() => onDay(day)}>
                      {day.toLocaleDateString(undefined, { weekday: 'short' })} <b>{day.getDate()}</b>
                    </button>
                  )}
                  <div className="calendar-whole" onClick={(event) => event.target === event.currentTarget && setSlot({ day: day.getTime(), hour: null })}>
                    {own.map((one) => (
                      <button key={one.key} type="button" className="calendar-block" style={colour(one)} aria-label={`${one.title || NAMELESS}, ${whenText(one)}`} onClick={() => onOpen(one)}>
                        <b>{one.title || NAMELESS}</b>
                      </button>
                    ))}
                    {chosen && (
                      <button type="button" className="calendar-slot" aria-label={`New event, all day ${longDay(day)}`} onClick={() => onNew(day, null)}>
                        <Glyph name="plus" size={18} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="calendar-hours" ref={hours}>
        <div className="calendar-side" aria-hidden="true">
          {Array.from({ length: 24 }, (_, hour) => (
            <span key={hour} style={{ height: HOUR_HEIGHT }}>
              {hour > 0 && new Date(2026, 0, 1, hour).toLocaleTimeString(undefined, half ? { hour: 'numeric', hour12: true } : { hour: '2-digit', minute: '2-digit', hour12: false })}
            </span>
          ))}
        </div>
        <div className="calendar-window" style={{ height: 24 * HOUR_HEIGHT }}>
          <div className="calendar-track" style={track}>
            {days.map((day, at) => (
              <div key={day.getTime()} className="calendar-cell" aria-hidden={!near(at) || undefined}>
                <Column {...{ day, items, slot, now, onOpen, onNew }} onSlot={setSlot} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The way back to today, with today's date in it. */
function Today({ onTap }: { onTap: () => void }) {
  return (
    <button type="button" className="calendar-today" aria-label="Today" onClick={onTap}>
      <svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M3 5.500h24v22H3zM3 10.500h24M9 2.500v5M21 2.500v5" />
      </svg>
      <span>{useNow().getDate()}</span>
    </button>
  );
}

export const calendarPack = createPack('calendar', [
  adapt({
    name: 'Calendar.Month',
    component: Month,
    published: { selected: null, marks: null },
    events: { onSelect: '' },
    props: (node) => ({ selected: node.selected ?? dayOf(new Date()), marks: node.marks ?? new Map(), onSelect: (value: Date) => node.doSelect({ value }) }),
  }),
  adapt({
    name: 'Calendar.Agenda',
    component: Agenda,
    published: { day: null, items: [] },
    events: { onOpen: '' },
    props: (node) => ({ day: node.day ?? dayOf(new Date()), items: node.items, onOpen: (value: Coloured) => node.doOpen({ value }) }),
  }),
  adapt({
    name: 'Calendar.Days',
    component: Days,
    published: { first: null, count: 1, items: [], again: 0 },
    events: { onOpen: '', onNew: '', onMove: '', onDay: '' },
    props: (node) => ({
      first: node.first ?? dayOf(new Date()),
      count: node.count,
      items: node.items,
      again: node.again,
      onOpen: (value: Coloured) => node.doOpen({ value }),
      onNew: (day: Date, hour: number | null) => node.doNew({ value: { day, hour } }),
      onMove: (value: number) => node.doMove({ value }),
      onDay: (value: Date) => node.doDay({ value }),
    }),
  }),
  adapt({ name: 'Calendar.Today', component: Today, published: {}, events: { onPick: '' }, props: (node) => ({ onTap: () => node.doPick({}) }) }),
]);
