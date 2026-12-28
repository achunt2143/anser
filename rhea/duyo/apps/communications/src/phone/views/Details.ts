import { dayText, timeText } from '#kit';
import { followNames, whose } from '#kit/names.js';
import { people } from '#kit/people.js';
import { view, type ComponentDefinition } from '@duyojs/duyo';

import { missed, outgoing, type Group } from '../log.js';
import { callerOf, directionOf, numberText } from './Row.js';
import spec from './Details.view.json';
import type { CodeBehind } from './Details.view.gen.js';

/** `42 s`, `3 min 5 s`, `1 h 2 min`. */
export function lengthText(ms: number): string {
  const seconds = Math.round(ms / 1000);
  const [h, min, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return h ? `${h} h ${min} min` : min ? `${min} min ${s} s` : `${s} s`;
}

/** Each call of a day with one number, and what can be done with that number. */
export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(followNames(() => !this.destroyed && this.groupChanged()));
    this.groupChanged();
  },
  groupChanged() {
    const group = this.group as Group | null;
    if (!group || !this.$.body) return;
    const { number, calls } = group;
    const { icon, text } = directionOf(group);
    const match = whose(number);
    const parts: ComponentDefinition[] = [
      ...(number
        ? [
            { kind: 'rhea.Item', content: number, detail: match ? numberText(number).split(',')[0] : 'Call', icon: 'phone', attributes: { 'aria-label': `Call ${number}` }, ontap: 'callTapped' },
            { kind: 'rhea.Item', content: 'Send message', icon: 'message', ontap: 'writeTapped' },
            ...(match
              ? [{ kind: 'rhea.Item', content: 'View contact', icon: 'person', ontap: 'viewTapped' }]
              : [
                  { kind: 'rhea.Item', content: 'Create new contact', icon: 'add-person', ontap: 'newTapped' },
                  { kind: 'rhea.Item', content: 'Add to an existing contact', icon: 'people', ontap: 'addTapped' },
                ]),
          ]
        : []),
      { kind: 'rhea.Subheader', content: dayText(new Date(group.id[0])) },
      ...calls.map(({ date, duration }) => ({
        kind: 'rhea.Item',
        content: timeText(new Date(date)),
        detail: text,
        icon,
        value: duration ? lengthText(duration) : missed(group) ? 'Missed' : outgoing(group) ? 'Canceled' : '',
      })),
    ];
    this.$.header.setContent(callerOf(group));
    this.$.body.destroyComponents();
    this.$.body.createComponents(parts, { owner: this });
  },
  number() {
    return (this.group as Group).number;
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
  callTapped() {
    this.doCall({ value: this.number() });
    return true;
  },
  writeTapped() {
    people.write(this.number());
    return true;
  },
  viewTapped() {
    const match = whose(this.number());
    if (match) people.view(match.contact.id);
    return true;
  },
  newTapped() {
    people.create({ tel: this.number() });
    return true;
  },
  addTapped() {
    void people.addTo({ tel: this.number() });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
