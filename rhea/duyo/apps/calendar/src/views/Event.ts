import { onTimeChange } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { reminderText, whenText, type Occurrence } from '../model.js';
import * as store from '../store.js';
import { mayChange } from '../sync.js';
import spec from './Event.view.json';
import type { CodeBehind } from './Event.view.gen.js';

/** All that is known of an event, at one of its times. */
export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(onTimeChange(() => this.draw()));
    this.draw();
  },
  draw() {
    const occurrence = this.occurrence as Occurrence;
    const event = store.event(occurrence.eventId);
    const calendar = store.calendar(occurrence.calendarId);
    const { title, place, notes, allDay, reminders } = occurrence;
    this.$.heading.setContent(title || 'Untitled event');
    this.$.when.setContent(whenText(occurrence));
    this.$.own.set('style', `--colour: ${calendar?.colour ?? 'transparent'}`);
    this.$.calendar.setContent(calendar?.name ?? '');
    for (const [name, text] of [['place', place], ['notes', notes]] as const) {
      this.$[name].setContent(text.trim());
      this.$[name].setShowing(!!text.trim());
      this.$[`${name}Title`].setShowing(!!text.trim());
    }
    this.$.remindersTitle.setShowing(reminders.length > 0);
    this.$.reminders.destroyComponents();
    this.$.reminders.createComponents(
      reminders.map((seconds) => ({ classes: 'calendar-reminder', content: reminderText(seconds, allDay) })),
      { owner: this as unknown as Component },
    );
    this.$.edit.setShowing(!!event && mayChange(event));
    const why = event?.repeats ? 'This event repeats. It can only be changed where it was made.' : calendar && !calendar.writable ? 'This calendar can only be read.' : '';
    this.$.why.setContent(why);
    this.$.why.setShowing(!!why);
  },
  editTapped() {
    this.doEdit({ value: store.event((this.occurrence as Occurrence).eventId) });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
