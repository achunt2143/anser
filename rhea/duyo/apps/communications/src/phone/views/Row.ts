import { timeText } from '#kit';
import { labelOf, nameOf } from '#kit/contacts.js';
import { whose } from '#kit/names.js';
import { kind, type Component } from '@duyojs/duyo';

import { missed, outgoing, type Group } from '../log.js';

export interface Row {
  id: string;
  heading?: string;
  group?: Group;
  marked?: boolean | undefined;
}

export const callerOf = ({ number, emergency, voicemail }: { number: string; emergency?: boolean; voicemail?: boolean }): string => {
  if (voicemail) return 'Voicemail';
  if (emergency) return 'Emergency number';
  const match = whose(number);
  return match ? nameOf(match.contact) : number || 'Withheld number';
};
/** What kind of number it is, and the number, unless that is all there is to say. */
export const numberText = (number: string): string => {
  const match = whose(number);
  return match ? `${labelOf(match.number.type?.[0] || 'other')}, ${number}` : '';
};
export const directionOf = (group: Group): { icon: string; text: string } =>
  missed(group) ? { icon: 'call-missed', text: 'Missed call' } : outgoing(group) ? { icon: 'call-out', text: 'Outgoing call' } : { icon: 'call-in', text: 'Incoming call' };

const say = (row: Component, event: 'doPicked' | 'doHeld' | 'doInfo') => (row as unknown as Record<string, (event: object) => void>)[event]!({ value: row['item'] });

/** The calls of one day with one number, or the day above them. */
kind({
  name: 'Phone.Row',
  kind: 'rhea.Row',
  classes: 'call-row',
  events: { onPicked: '', onHeld: '', onInfo: '' },
  itemChanged() {
    const { heading, group, marked } = this['item'] as Row;
    if (!this.children.length) {
      this.createComponents(
        [
          group
            ? {
                name: 'call',
                kind: 'rhea.Item',
                ontap: 'callTapped',
                oncontextmenu: 'callHeld',
                components: [
                  { name: 'tick', kind: 'rhea.Icon', icon: 'tick' },
                  { name: 'info', kind: 'rhea.RoundButton', size: 'small', tone: 'bare', icon: 'info', ontap: 'infoTapped' },
                ],
              }
            : { name: 'heading', kind: 'rhea.Subheader' },
        ],
        { owner: this },
      );
    }
    const $ = this.$ as Record<string, Component>;
    if (!group) return void $['heading']!.setContent(heading ?? '');
    const { icon, text } = directionOf(group);
    const caller = callerOf(group);
    const match = whose(group.number);
    $['call']!.setContent(group.retryCount > 1 ? `${caller} (${group.retryCount})` : caller);
    $['call']!.set('detail', `${timeText(new Date(group.lastEntryDate))}, ${match ? labelOf(match.number.type?.[0] || 'other') : text}`);
    $['call']!.set('icon', icon);
    $['call']!.setTone(missed(group) ? 'danger' : 'plain');
    $['call']!.set('attributes', marked === undefined ? { 'aria-label': `${caller}, ${text}` } : { role: 'checkbox', 'aria-checked': String(marked) });
    $['tick']!.setShowing(!!marked);
    $['info']!.set('label', `About the call with ${caller}`);
    $['info']!.setShowing(marked === undefined);
  },
  callTapped() {
    say(this, 'doPicked');
    return true;
  },
  callHeld(_sender: Component, event: { preventDefault?: () => void }) {
    event.preventDefault?.();
    say(this, 'doHeld');
    return true;
  },
  infoTapped() {
    say(this, 'doInfo');
    return true;
  },
});
