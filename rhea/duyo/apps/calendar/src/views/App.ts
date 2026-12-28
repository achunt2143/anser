import { hour12, onMessage, onShown, onTimeChange, stayAwake, type Stack } from '#kit';
import { kept } from '#kit/db.js';
import { notice } from '#kit/notes.js';
import { view, type Component } from '@duyojs/duyo';
import type { Appointment } from '@duyojs/rhea/calendar';

import { addDays, addMonths, dayOf, daysBetween, fiveDaysOf, HOUR, longDay, monthText, sameDay, TROUBLES, weeksOf, type Event, type Occurrence, type Trouble } from '../model.js';

type Coloured = Occurrence & Appointment;
import { comeToFront, planReminders, planSync, remind, takeBack, type Noted, type Wake } from '../reminders.js';
import { occurrences } from '../series.js';
import * as store from '../store.js';
import { remoteAccounts, sync } from '../sync.js';
import './Account.js';
import './Drawer.js';
import './Edit.js';
import './Event.js';
import './Settings.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';

/** Several properties of one part. */
const assign = (part: Component, values: Record<string, unknown>) => {
  for (const [name, value] of Object.entries(values)) part.set(name, value);
};

const VIEWS = ['month', 'week', 'day'] as const;

export default view(spec, {
  create() {
    this.inherited();
    this.day = dayOf(new Date());
    this.today = this.day;
    this.stops = [
      store.onChange(() => this.changed()),
      onTimeChange(() => this.changed()),
      onShown((shown) => shown && this.shown()),
    ];
    this.ready = this.begin();
    onMessage<{ data: Wake; date?: Date }>('alarm', ({ data }) => void this.woken(data));
    onMessage<{ clicked: boolean; data: Noted | null }>('notification', ({ clicked, data }) => void (clicked && data && this.showNoted(data)));
  },
  async begin() {
    await store.load();
    const at = VIEWS.indexOf(await kept.get('calendar.view', 'month'));
    if (this.destroyed) return;
    this.$.tabs.setSelected(Math.max(0, at));
    this.draw();
    // Whatever happened to the phone meanwhile: the next reminder is asked for once more.
    await Promise.all([planReminders(), planSync(), store.publish()]).catch(() => {});
  },
  destroy() {
    for (const stop of this.stops) stop();
    return this.inherited();
  },

  /** Events or calendars are others now. */
  changed() {
    this.draw();
    clearTimeout(this.later);
    this.later = setTimeout(() => {
      planReminders().catch(() => {});
      planSync().catch(() => {});
      void store.publish();
    }, 300);
  },
  /** It was away, maybe overnight: who had looked at today sees today again. */
  shown() {
    const today = dayOf(new Date());
    if (sameDay(today, this.today)) return;
    if (sameDay(this.day, this.today)) this.day = today;
    this.today = today;
    this.draw();
  },

  // ---- What is shown

  tab(): (typeof VIEWS)[number] {
    return VIEWS[this.$.tabs.selected as number] ?? 'month';
  },
  coloured(from: Date, to: Date): Coloured[] {
    return store.between(from, to).map((one) => ({ ...one, color: store.calendar(one.calendarId)!.colour, reminded: one.reminders.length > 0 }));
  },
  draw() {
    if (this.destroyed) return;
    const tab = this.tab();
    const day = this.day as Date;
    this.$.month.setShowing(tab === 'month');
    this.$.days.setShowing(tab !== 'month');
    this.$.header.setContent(tab === 'day' ? day.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : monthText(day));
    if (tab === 'month') {
      // The months next to it are in sight as soon as a finger moves it.
      const [from, to] = [weeksOf(addMonths(day, -1))[0]!, addDays(weeksOf(addMonths(day, 1)).at(-1)!, 7)];
      const all: Coloured[] = this.coloured(from, to);
      const marks = new Map<number, string[]>();
      for (const one of all) {
        for (let at = dayOf(Math.max(one.start, from.getTime())); at.getTime() < Math.max(one.end, one.start + 1) && at < to; at = addDays(at, 1)) {
          const dots = marks.get(at.getTime());
          if (dots) dots.push(one.color);
          else marks.set(at.getTime(), [one.color]);
        }
      }
      assign(this.$.grid, { selected: day, marks });
      this.$.date.setContent(longDay(day));
      const next = addDays(day, 1).getTime();
      assign(this.$.agenda, { day, items: all.filter((one) => one.start < next && (one.end > day.getTime() || one.start >= day.getTime())), hour12: hour12() });
    } else {
      const count = tab === 'week' ? 5 : 1;
      const first = tab === 'week' ? this.firstOf(day) : day;
      assign(this.$.days, { first, count, items: this.coloured(addDays(first, -count), addDays(first, 2 * count)), hour12: hour12() });
    }
  },
  /** The first of the five days on the week page. It stays while the day is among them. */
  firstOf(day: Date): Date {
    const from = this.weekFrom as Date | undefined;
    const at = from ? daysBetween(from, day) : -1;
    return (this.weekFrom = from && at >= 0 && at < 5 ? from : fiveDaysOf(day));
  },
  go(day: Date) {
    this.day = day;
    this.draw();
  },

  daySelected(_sender, event) {
    this.go(event['value'] as Date);
    return true;
  },
  tabChosen() {
    void kept.set('calendar.view', this.tab());
    this.weekFrom = undefined;
    this.draw();
    return true;
  },
  todayTapped() {
    this.weekFrom = undefined;
    this.$.days.set('again', (this.$.days.get('again') as number) + 1);
    this.go(dayOf(new Date()));
    return true;
  },
  daysMoved(_sender, event) {
    const days = event['value'] as number;
    if (this.tab() === 'week') this.weekFrom = addDays(this.weekFrom as Date, days);
    this.go(this.tab() === 'week' ? (this.weekFrom as Date) : addDays(this.day as Date, days));
    return true;
  },
  dayOpened(_sender, event) {
    this.$.tabs.setSelected(2);
    this.go(event['value'] as Date);
    return true;
  },

  // ---- Events

  eventOpened(_sender, event) {
    this.show(event['value'] as Occurrence);
    return true;
  },
  show(occurrence: Occurrence, slide = true) {
    (this.$.pages as unknown as Stack).push({ kind: 'Calendar.Event', occurrence, onEdit: 'editTapped' }, this as unknown as Component, slide);
  },
  /** A new event begins with the next full hour, or where the finger was. */
  newTapped() {
    const day = this.day as Date;
    const now = new Date();
    const hour = sameDay(day, now) ? now.getHours() + 1 : 8;
    this.edit(null, { start: new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.min(hour, 23)), allDay: false });
    return true;
  },
  slotTapped(_sender, event) {
    const { day, hour } = event['value'] as { day: Date; hour: number | null };
    this.edit(null, { start: new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour ?? 8), allDay: hour === null });
    return true;
  },
  editTapped(_sender: Component, event: Record<string, unknown>) {
    this.edit(event['value'] as Event);
    return true;
  },
  edit(event: Event | null, begin?: { start: Date; allDay: boolean }) {
    (this.$.pages as unknown as Stack).push({ kind: 'Calendar.Edit', event, begin, onSaved: 'eventSaved', onRemoved: 'eventRemoved' }, this as unknown as Component);
  },
  eventSaved(_sender: Component, happened: Record<string, unknown>) {
    const event = happened['value'] as Event;
    takeBack(event.id);
    (this.$.pages as unknown as Stack).clear();
    // Where it is now, so that it is seen.
    const [first] = occurrences(event, -8.64e15 / 2, 8.64e15 / 2);
    if (first) this.go(dayOf(first.start));
    if (!store.calendar(event.calendarId)?.shown) this.$.toast.say('Saved. The event’s calendar is hidden.');
    return true;
  },
  eventRemoved(_sender: Component, happened: Record<string, unknown>) {
    takeBack((happened['value'] as Event).id);
    (this.$.pages as unknown as Stack).clear();
    return true;
  },

  // ---- Calendars and settings

  menuTapped() {
    this.$.drawer.setOpen(true);
    return true;
  },
  settingsTapped() {
    this.$.drawer.setOpen(false);
    (this.$.pages as unknown as Stack).push({ kind: 'Calendar.Settings', onSaid: 'said' }, this as unknown as Component);
    return true;
  },
  said(_sender, event) {
    this.$.toast.say(event['value'] as string);
    return true;
  },

  // ---- The phone wakes the calendar, or somebody tapped a notice

  async woken(data: Wake) {
    // The phone may sleep again at once.
    const awake = stayAwake('cpu', 60_000);
    await this.ready;
    if (data?.type === 'reminder') await remind(data.at, (what) => void this.showNoted(what));
    if (data?.type === 'sync') await this.lookForNews();
    await planReminders().catch(() => {});
    await store.publish();
    awake();
  },
  async lookForNews() {
    const before = remoteAccounts().filter(({ error }) => error === 'login').length;
    await planSync().catch(() => {});
    await sync();
    const wrong = remoteAccounts().filter(({ error }) => error === 'login');
    // Told once: only the user can put it right.
    if (wrong.length > before) {
      const note = notice('Calendar sync error', { body: `${wrong[0]!.user}: ${TROUBLES['login' satisfies Trouble]}`, tag: 'sync', icon: '/rhea/skin/icons/calendar.svg' }, () => {
        note.close();
        void comeToFront();
        this.settingsTapped();
      });
    }
  },
  async showNoted({ eventId, key }: Noted) {
    void comeToFront();
    await this.ready;
    takeBack(eventId);
    const event = store.event(eventId);
    if (!event) return;
    const start = Number(key.split('@').at(-1));
    const all = occurrences(event, start - HOUR, start + HOUR);
    const occurrence = all.find((one) => one.key === key) ?? all[0] ?? occurrences(event, event.start - HOUR * 24, event.end + HOUR * 24)[0];
    if (!occurrence) return;
    (this.$.pages as unknown as Stack).clear();
    this.go(dayOf(occurrence.start));
    this.show(occurrence);
  },
} satisfies CodeBehind & Record<string, unknown>);
