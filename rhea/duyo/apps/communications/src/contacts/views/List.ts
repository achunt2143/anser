import { byName, firstOf, initialsOf, nameOf, plain, digitsOf, smallPhoto, type Contact } from '#kit/contacts.js';
import { kind, type Component } from '@duyojs/duyo';

/** What a list of people is drawn from: headings and people, one after the other. */
interface Row {
  id: string;
  heading?: string;
  contact?: Contact;
  marked?: boolean | undefined;
}

type Named = Record<string, Component>;

/** Somebody, or the letter above them. In a list to choose from it can be ticked. */
kind({
  name: 'Contacts.Row',
  kind: 'rhea.Row',
  classes: 'people-row',
  events: { onPicked: '' },
  itemChanged() {
    const { heading, contact, marked } = this['item'] as Row;
    if (!this.children.length) {
      this.createComponents(
        [
          heading !== undefined
            ? { name: 'heading', kind: 'rhea.Subheader', content: heading }
            : { name: 'person', kind: 'rhea.Item', ontap: 'personTapped', components: marked === undefined ? [] : [{ name: 'tick', kind: 'rhea.Icon', icon: 'tick' }] },
        ],
        { owner: this },
      );
    }
    if (!contact) return;
    const { person, tick } = this.$ as Named;
    person!.setContent(nameOf(contact));
    person!.set('detail', firstOf(contact.givenName) || firstOf(contact.familyName) ? firstOf(contact.org) : '');
    person!.set('picture', smallPhoto(contact));
    person!.set('initials', initialsOf(contact) || '#');
    if (!tick) return;
    tick.setShowing(!!marked);
    person!.set('attributes', { role: 'checkbox', 'aria-checked': String(!!marked) });
  },
  personTapped() {
    (this as unknown as { doPicked(event: object): void }).doPicked({ value: (this['item'] as Row).contact });
    return true;
  },
});

/** The letter somebody is found under: `É` with E, everything that is no letter with `#`. */
export function groupOf(key: string): string {
  const letter = [...key][0]?.toUpperCase() ?? '#';
  return /\p{L}/u.test(letter) ? letter : '#';
}

export const matches = (contact: Contact, words: string): boolean => {
  const text = plain([nameOf(contact), ...(contact.givenName ?? []), ...(contact.familyName ?? []), ...(contact.org ?? []), ...(contact.email ?? []).map(({ value }) => value)].join(' '));
  const number = digitsOf(words);
  return plain(words).split(/\s+/).every((word) => text.split(/\s+/).some((part) => part.startsWith(word)) || (word.length > 2 && text.includes(word))) || (number.length > 1 && (contact.tel ?? []).some(({ value }) => digitsOf(value).includes(number)));
};

export interface Shown {
  people: Contact[];
  byLast?: boolean;
  /** Only who fits these words, without headings. */
  words?: string;
  /** Those who are ticked, in a list to choose from. */
  marked?: Set<string>;
  /** The people to call in an emergency, above all others. */
  emergency?: Array<string | null>;
}

/** So many people fill the first screen. The others follow when it is drawn. */
const FIRST = 14;

/** Everybody, under their letters, with the favorites on top. */
kind({
  name: 'Contacts.List',
  kind: 'rhea.Page',
  classes: 'people-page',
  events: { onPicked: '' },
  components: [
    { name: 'rows', kind: 'rhea.List', itemKind: 'Contacts.Row' },
    { name: 'letters', kind: 'rhea.LetterIndex', onJump: 'jumped', showing: false },
  ],
  show({ people, byLast = false, words = '', marked, emergency = [] }: Shown) {
    const { key, compare } = byName(byLast);
    const mark = (contact: Contact) => (marked ? marked.has(contact.id) : undefined);
    const rows: Row[] = [];
    const letters: string[] = [];
    if (words.trim()) {
      for (const contact of people.filter((one) => matches(one, words)).sort(compare)) rows.push({ id: contact.id, contact, marked: mark(contact) });
    } else {
      const above = (heading: string, some: Contact[]) => {
        if (some.length) rows.push({ id: `: ${heading}`, heading }, ...some.map((contact) => ({ id: `${heading}: ${contact.id}`, contact, marked: mark(contact) })));
      };
      if (!marked) {
        above('ICE Contacts', emergency.flatMap((id) => people.find((one) => one.id === id) ?? []));
        above('Favorites', people.filter(({ category }) => category?.includes('favorite')).sort(compare));
      }
      const groups = group(people, (one) => groupOf(key(one)));
      for (const letter of [...groups.keys()].sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)))) {
        letters.push(letter);
        rows.push({ id: `: ${letter}`, heading: letter }, ...groups.get(letter)!.sort(compare).map((contact) => ({ id: contact.id, contact, marked: mark(contact) })));
      }
    }
    const list = this.$.rows!;
    cancelAnimationFrame(this['later'] as number);
    if (!(list['items'] as Row[]).length && rows.length > FIRST) {
      list.setItems(rows.slice(0, FIRST));
      this['later'] = requestAnimationFrame(() => (this['later'] = requestAnimationFrame(() => !this.destroyed && list.setItems(rows))));
    } else list.setItems(rows);
    const long = letters.length > 4;
    this.$.letters!.set('letters', letters);
    this.$.letters!.setShowing(long);
    list.set('classes', long ? 'with-letters' : '');
    return rows.some(({ contact }) => contact);
  },
  jumped(_sender: Component, event: Record<string, unknown>) {
    const rows = this.$.rows!.children;
    const row = rows.find((one) => (one['item'] as Row).id === `: ${String(event['value'])}`);
    document.querySelector(`[data-duyo-id="${row?.id}"]`)?.scrollIntoView({ block: 'start' });
    return true;
  },
});

function group<T>(all: T[], by: (one: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const one of all) {
    const known = groups.get(by(one));
    if (known) known.push(one);
    else groups.set(by(one), [one]);
  }
  return groups;
}

export interface List extends Component {
  /** Returns whether anybody is in it. */
  show(what: Shown): boolean;
}
