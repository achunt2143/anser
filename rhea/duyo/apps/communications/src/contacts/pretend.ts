import { pretendActivity, pretendWhereNeeded, type PretendPhone } from '#kit/pretend.js';

const person = (id: number, given: string, family: string, more: Record<string, unknown> = {}) => ({
  id: `person-${id}`,
  givenName: given ? [given] : null,
  familyName: family ? [family] : null,
  name: [[given, family].filter(Boolean).join(' ')],
  tel: [{ type: ['mobile'], value: `+1 555 01${String(id).padStart(2, '0')}` }],
  ...more,
});

/** Made-up people for a browser. `?pick=webcontacts/tel` and the like open the page as an activity does. */
export function pretendPeople(): PretendPhone | null {
  const pretend = pretendWhereNeeded();
  if (!pretend) return null;
  const people = [
    person(1, 'Ada', 'Lovelace', {
      org: ['Analytical Engines'],
      tel: [{ type: ['mobile'], value: '+1 555 0101', carrier: 'Orbit' }, { type: ['work'], value: '+1 555 0177' }],
      email: [{ type: ['work'], value: 'ada@example.org' }],
      adr: [{ type: ['home'], streetAddress: '12 St James Square', postalCode: 'SW1Y 4JH', locality: 'London', countryName: 'United Kingdom' }],
      bday: new Date('1815-12-10T00:00:00Z'),
      note: ['Knows how to weave algebra.'],
      category: ['favorite'],
    }),
    person(2, 'Alan', 'Turing', { org: ['Bletchley Park'] }),
    person(3, 'Grace', 'Hopper', { category: ['favorite'] }),
    person(4, 'Émilie', 'du Châtelet'),
    person(5, 'Katherine', 'Johnson'),
    person(6, 'Mary', 'Jackson'),
    person(7, 'Margaret', 'Hamilton'),
    person(8, 'Hedy', 'Lamarr'),
    person(9, 'Radia', 'Perlman'),
    person(10, 'Barbara', 'Liskov'),
    person(11, 'Tim', 'Berners-Lee'),
    person(12, 'Dennis', 'Ritchie'),
    person(13, '', '', { name: null, org: ['Taxi Central'] }),
    person(14, 'A.', 'Lovelace', { tel: [{ type: ['home'], value: '555 0101' }], email: [{ type: ['personal'], value: 'lovelace@example.org' }] }),
  ];
  for (const one of people) pretend.contacts.set(one.id, one);
  pretend.answerActivity = (name) => (name === 'pick' ? new Error('ActivityCanceled') : undefined);
  for (const [name, type] of new URLSearchParams(location.search)) {
    if (['pick', 'new', 'update', 'open'].includes(name)) pretend.send('activity', pretendActivity(name, { type, params: { id: 'person-2', tel: '+1 555 0199' } }));
  }
  return pretend;
}
