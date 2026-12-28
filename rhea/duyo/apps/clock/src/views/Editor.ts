import { hour12, onShown, onTimeChange, playSound, settings } from '#kit';
import { view } from '@duyojs/duyo';

import { repeatText, SOUNDS, timeValue, WEEK, type Alarm } from '../model.js';
import { soundFile } from '../ringing.js';
import spec from './Editor.view.json';
import type { CodeBehind } from './Editor.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    this.$.days.setOptions(WEEK);
    this.$.sound.setOptions(SOUNDS);
    this.$.time.setHour12(hour12());
    this.stops = [
      onTimeChange(() => this.$.time.setHour12(hour12())),
      onShown((shown) => !shown && this.hush()),
      settings.watch('audio.volume.alarm', 15, (volume) => this.$.volume.setValue(volume)),
    ];
  },
  /** Lets the user hear the sound, as loud as it will be. */
  hear() {
    this.hush();
    const sound = String(this.$.sound.value);
    if (sound) this.sound = { stop: playSound(soundFile(sound), 'alarm'), timer: setTimeout(() => this.hush(), 6000) };
  },
  hush() {
    clearTimeout(this.sound?.timer);
    this.sound?.stop();
    this.sound = null;
  },
  soundPicked() {
    this.hear();
    return true;
  },
  /** The volume is the phone's, the same for every alarm. */
  volumeChanged(_sender, event) {
    void settings.set({ 'audio.volume.alarm': event['value'] }).then(() => this.open && this.hear());
    return true;
  },
  openChanged() {
    if (!this.open) this.hush();
  },
  destroy() {
    this.hush();
    for (const stop of this.stops) stop();
    return this.inherited();
  },
  /** Opens on a copy: nothing is kept until Done. */
  edit(alarm: Alarm) {
    const fresh = alarm.id === undefined;
    this.setAlarm(alarm);
    this.$.header.setContent(fresh ? 'New alarm' : 'Edit alarm');
    this.$.label.setValue(alarm.label);
    this.$.time.setValue(timeValue(alarm.hour, alarm.minute));
    this.$.days.setValue(alarm.days);
    this.daysPicked();
    this.$.sound.setValue(alarm.sound);
    this.$.snooze.setValue(alarm.snooze);
    this.$.vibrate.setValue(alarm.vibrate);
    this.$.remove.setShowing(!fresh);
    this.setOpen(true);
  },
  daysPicked() {
    this.$.days.setSummary(repeatText(this.$.days.value as number[]));
    return true;
  },
  closeTapped() {
    this.setOpen(false);
    return true;
  },
  doneTapped() {
    const [hour, minute] = this.$.time.value.split(':').map(Number);
    const alarm: Alarm = {
      ...(this.alarm as Alarm),
      hour: hour!,
      minute: minute!,
      label: this.$.label.value.trim(),
      days: this.$.days.value as number[],
      sound: String(this.$.sound.value),
      snooze: Number(this.$.snooze.value),
      vibrate: this.$.vibrate.value,
    };
    this.setOpen(false);
    this.doSave({ value: alarm });
    return true;
  },
  removeTapped() {
    this.$.ask.setOpen(true);
    return true;
  },
  removeConfirmed() {
    this.setOpen(false);
    this.doDelete({ value: this.alarm });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
