import { hour12, onTimeChange } from '#kit';
import { view } from '@duyojs/duyo';

import { DAY, HOUR, keptDay, reminderChoices, reminderText, shownDay, type Details, type Event } from '../model.js';
import * as store from '../store.js';
import { removeEvent, saveEvent, wordsFor } from '../sync.js';
import spec from './Edit.view.json';
import type { CodeBehind } from './Edit.view.gen.js';

const two = (number: number) => String(number).padStart(2, '0');
const dateValue = (day: Date) => `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
const timeValue = (at: Date) => `${two(at.getHours())}:${two(at.getMinutes())}`;
const momentOf = (date: string, time: string): Date => {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return new Date(year!, month! - 1, day, hour, minute);
};

/** An event to be made or changed. The times are kept as the fields show them; a day's end is its last day there. */
export default view(spec, {
  create() {
    this.inherited();
    const event = this.event as Event | null;
    const writable = store.calendars().filter((one) => one.writable);
    this.$.header.setContent(event ? 'Edit event' : 'New event');
    this.$.remove.setShowing(!!event);
    this.$.calendar.setOptions(writable.map(({ id, name }) => ({ value: id, label: name })));
    // A server knows an event by its place, so it stays where it is.
    this.$.calendar.setDisabled(!!event || writable.length < 2);
    this.$.calendar.setValue(event?.calendarId ?? (writable.find((one) => one.id === store.wished().calendar) ?? writable.find((one) => one.shown) ?? writable[0])?.id ?? null);
    if (event) {
      const { title, place, notes, allDay, reminders } = event;
      this.$.title.setValue(title);
      this.$.place.setValue(place);
      this.$.notes.setValue(notes);
      this.$.allDay.setValue(allDay);
      const [start, end] = allDay ? [shownDay(event.start), shownDay(Math.max(event.start, event.end - DAY))] : [new Date(event.start), new Date(event.end)];
      this.fill(start, end);
      if (allDay) this.usualTimes(start);
      this.setReminders(reminders);
    } else {
      const { start, allDay } = this.begin as { start: Date; allDay: boolean };
      this.$.allDay.setValue(allDay);
      this.fill(start, new Date(start.getTime() + (allDay ? 0 : HOUR)));
      if (allDay) this.usualTimes(start);
      this.usualReminders();
    }
    this.showTimes();
    this.onDestroy(onTimeChange(() => this.showTimes()));
    this.typed();
  },
  /** For when it becomes one with times again. */
  usualTimes(day: Date) {
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 8);
    this.$.startTime.setValue(timeValue(start));
    this.$.endTime.setValue(timeValue(new Date(start.getTime() + HOUR)));
  },
  fill(start: Date, end: Date) {
    this.$.startDate.setValue(dateValue(start));
    this.$.startTime.setValue(timeValue(start));
    this.$.endDate.setValue(dateValue(end));
    this.$.endTime.setValue(timeValue(end));
    this.length = end.getTime() - start.getTime();
  },
  times(): [Date, Date] {
    const allDay = this.$.allDay.value;
    const time = (name: 'start' | 'end') => momentOf(this.$[`${name}Date`].value, allDay ? '00:00' : this.$[`${name}Time`].value);
    return [time('start'), time('end')];
  },
  showTimes() {
    const allDay = this.$.allDay.value;
    for (const field of [this.$.startTime, this.$.endTime]) {
      field.setShowing(!allDay);
      field.setHour12(hour12());
    }
  },

  typed() {
    this.$.save.setDisabled(this.saving || !(this.$.title.value.trim() || this.$.place.value.trim()));
    return true;
  },
  /** How long it is stays as it was. */
  startChanged() {
    const [start] = this.times();
    if (this.$.allDay.value) {
      const last = new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.round((this.length as number) / DAY));
      this.$.endDate.setValue(dateValue(last));
      return true;
    }
    const end = new Date(start.getTime() + (this.length as number));
    this.$.endDate.setValue(dateValue(end));
    this.$.endTime.setValue(timeValue(end));
    return true;
  },
  endChanged() {
    const [start, end] = this.times();
    if (end.getTime() < start.getTime()) {
      const allDay = this.$.allDay.value;
      this.$.toast.say(allDay || this.$.endDate.value < this.$.startDate.value ? 'The event cannot end before its start date.' : 'The event cannot end before its start time.');
      this.startChanged();
      return true;
    }
    this.length = end.getTime() - start.getTime();
    return true;
  },
  allDayChanged() {
    const [start, end] = this.times();
    // From days to times on one of them: an hour, and not to the same minute.
    this.length = Math.max(end.getTime() - start.getTime(), this.$.allDay.value ? 0 : HOUR);
    this.startChanged();
    this.showTimes();
    this.usualReminders();
    return true;
  },

  usualReminders() {
    const { timed, wholeDay } = store.wished();
    const usual = this.$.allDay.value ? wholeDay : timed;
    this.setReminders(usual === null ? [] : [usual]);
  },
  setReminders(seconds: number[]) {
    const allDay = this.$.allDay.value;
    const values = new Map([null, ...seconds].flatMap((one) => reminderChoices(allDay, one)).map((one) => [one.value, one]));
    values.delete('none');
    this.$.reminders.setOptions([...values.values()]);
    this.$.reminders.setValue(seconds);
    this.remindersChosen();
  },
  remindersChosen() {
    const seconds = this.$.reminders.value as number[];
    this.$.reminders.setSummary(seconds.length ? seconds.map((one) => reminderText(one, this.$.allDay.value)).join(', ') : 'None');
    return true;
  },

  details(): Details {
    const allDay = this.$.allDay.value;
    const [start, end] = this.times();
    return {
      title: this.$.title.value.trim(),
      place: this.$.place.value.trim(),
      notes: this.$.notes.value.trim(),
      allDay,
      start: allDay ? keptDay(start) : start.getTime(),
      end: allDay ? keptDay(end) + DAY : end.getTime(),
      reminders: [...(this.$.reminders.value as number[])].sort((a, b) => b - a),
    };
  },
  /** Holds the page while the server is asked, and says what it had against it. */
  async run(what: () => Promise<void>) {
    this.saving = true;
    this.typed();
    this.$.remove.setDisabled(true);
    this.$.wrong.setShowing(false);
    try {
      await what();
    } catch (error) {
      if (this.destroyed) return;
      this.$.wrong.setContent(wordsFor(error));
      this.$.wrong.setShowing(true);
    }
    this.saving = false;
    if (this.destroyed) return;
    this.typed();
    this.$.remove.setDisabled(false);
  },
  saveTapped() {
    void this.run(async () => {
      const calendarId = this.$.calendar.value as string;
      const event = this.event as Event | null;
      // With the version this page was opened with: if the account has a newer one meanwhile, that is said.
      const saved = await saveEvent(this.details(), calendarId, event);
      if (!event) void store.wish({ calendar: calendarId });
      if (!this.destroyed) this.doSaved({ value: saved });
    });
    return true;
  },
  removeTapped() {
    this.$.ask.set('content', `“${(this.event as Event).title || 'Untitled event'}” will be gone${store.calendar((this.event as Event).calendarId)?.url ? ', also from the account' : ''}.`);
    this.$.ask.setOpen(true);
    return true;
  },
  removeConfirmed() {
    void this.run(async () => {
      const event = this.event as Event;
      await removeEvent(event);
      if (!this.destroyed) this.doRemoved({ value: event });
    });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
