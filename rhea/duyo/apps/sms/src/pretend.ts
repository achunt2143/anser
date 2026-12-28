import { pretendActivity, pretendWhereNeeded, type PretendPhone } from '#kit/pretend.js';

/** Made-up conversations for a browser. `?new=websms/sms` and `?share=url` open the page as another app does. */
export function pretendMessages(): PretendPhone | null {
  const pretend = pretendWhereNeeded();
  if (!pretend) return null;
  const person = (id: string, given: string, family: string, number: string) =>
    pretend.contacts.set(id, { id, givenName: [given], familyName: [family], name: [`${given} ${family}`], tel: [{ type: ['mobile'], value: number }] });
  person('1', 'Ada', 'Lovelace', '+1 555 0101');
  person('2', 'Alan', 'Turing', '+1 555 0102');
  person('3', 'Grace', 'Hopper', '+1 555 0103');
  const minute = 60_000;
  const say = (thread: number, number: string, body: string, ago: number, mine = false, more: object = {}) =>
    pretend.messages.push({ id: pretend.messages.length + 1, threadId: thread, type: 'sms', delivery: mine ? 'sent' : 'received', deliveryStatus: mine ? 'not-applicable' : 'success', sender: mine ? '' : number, receiver: mine ? number : '', body, messageClass: 'normal', timestamp: Date.now() - ago * minute, sentTimestamp: Date.now() - ago * minute, deliveryTimestamp: 0, read: true, ...more });
  say(3, 'Orbit', 'Welcome to Orbit. Your plan: https://orbit.example.org/plan. Questions? Call 0800 555 0199.', 9000);
  say(2, '+15550102', 'Can a machine think?', 1600);
  say(2, '+15550102', 'Only if you ask it nicely.', 1590, true);
  say(1, '+15550101', 'The engine is ready. Do you want to see it on Thursday?', 1500);
  say(1, '+15550101', 'Yes! What time?', 1490, true);
  say(1, '+15550101', 'At four, 12 St James Square. Write to ada@example.org if you are late.', 40);
  say(1, '+15550101', 'I will be there 🎉', 38, true);
  say(1, '+15550101', 'And I bring cake.', 37, true, { delivery: 'error', deliveryStatus: 'error' });
  say(4, '+15550188', 'Is this still the number of the bakery?', 5, false, { read: false });
  for (const [name, type] of new URLSearchParams(location.search)) {
    if (name === 'new') pretend.send('activity', pretendActivity(name, { type, number: '+1 555 0103', body: 'On my way' }));
    if (name === 'share') pretend.send('activity', pretendActivity(name, { type: 'url', url: 'https://example.org/' }));
  }
  return pretend;
}
