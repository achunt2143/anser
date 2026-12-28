import { timeText } from '#kit';
import { initialsOf, nameOf, smallPhoto } from '#kit/contacts.js';
import { kind, type Component } from '@duyojs/duyo';

import { whose } from '#kit/names.js';

/** One conversation in the list, or a message to nobody yet; or the day above them. */
export interface Row {
  id: string;
  heading?: string;
  threadId?: number;
  draftId?: number;
  people?: string[];
  text?: string;
  time?: number;
  unread?: boolean;
  /** Something is written there that was not sent. */
  draft?: boolean;
  marked?: boolean | undefined;
}

export const peopleText = (numbers: string[]): string =>
  numbers
    .map((number) => {
      const match = whose(number);
      return match ? nameOf(match.contact) : number;
    })
    .join(', ') || '(No recipient)';

kind({
  name: 'Messages.Row',
  kind: 'rhea.Row',
  events: { onPicked: '', onHeld: '' },
  itemChanged() {
    const { heading, people = [], text = '', time = 0, unread, draft, marked } = this['item'] as Row;
    if (!this.children.length) {
      this.createComponents(
        [
          heading !== undefined
            ? { name: 'heading', kind: 'rhea.Subheader' }
            : { name: 'thread', kind: 'rhea.Item', ontap: 'threadTapped', oncontextmenu: 'threadHeld', components: [{ name: 'tick', kind: 'rhea.Icon', icon: 'tick' }] },
        ],
        { owner: this },
      );
    }
    const $ = this.$ as Record<string, Component>;
    if (heading !== undefined) return void $['heading']!.setContent(heading);
    const contact = people.length === 1 ? whose(people[0]!)?.contact : undefined;
    this.set('classes', 'thread');
    $['thread']!.set('unread', !!unread);
    $['thread']!.setContent(peopleText(people));
    $['thread']!.set('detail', draft ? `Draft: ${text}` : text);
    $['thread']!.set('value', timeText(new Date(time)));
    $['thread']!.set('picture', contact ? smallPhoto(contact) : null);
    $['thread']!.set('initials', people.length > 1 ? String(people.length) : (contact && initialsOf(contact)) || '#');
    $['thread']!.set('attributes', marked === undefined ? { 'aria-label': `${peopleText(people)}${unread ? ', unread' : ''}` } : { role: 'checkbox', 'aria-checked': String(marked) });
    $['tick']!.setShowing(!!marked);
  },
  threadTapped() {
    (this as unknown as { doPicked(event: object): void }).doPicked({ value: this['item'] });
    return true;
  },
  threadHeld(_sender: Component, event: { event?: Event; preventDefault?: () => void }) {
    event.preventDefault?.();
    (this as unknown as { doHeld(event: object): void }).doHeld({ value: this['item'] });
    return true;
  },
});
