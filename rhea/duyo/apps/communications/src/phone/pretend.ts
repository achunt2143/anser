import { pretendCall, type PretendPhone } from '#kit/pretend.js';

import { pretendPeople } from '../contacts/pretend.js';
import { addCall, allGroups } from './log.js';

/** Made-up calls for a browser. `?ring`, `?talk`, `?two`, `?three` and `?second` show the call window in its states. */
export function pretendCalls(): PretendPhone | null {
  const pretend = pretendPeople();
  if (!pretend) return null;
  const asked = new URLSearchParams(location.search);
  const connected = (number: string) => pretend.line.begin(pretendCall(number)).to('connected');
  if (asked.has('locked')) pretend.settings['lockscreen.locked'] = true;
  if (asked.has('ring')) pretend.ring(asked.get('ring') || '+1 555 0101');
  if (asked.has('talk') || asked.has('two') || asked.has('three') || asked.has('second')) connected('+1 555 0102');
  if (asked.has('two') || asked.has('three')) connected('+1 555 0103');
  if (asked.has('three')) {
    void pretend.line.conferenceGroup.add();
    connected('555 987 654');
  }
  if (asked.has('second')) pretend.ring('+1 555 0104');
  pretend.answerCall = (number) =>
    /^[*#]/.test(number)
      ? { result: new Promise((resolve) => setTimeout(() => resolve(number === '*#06#' ? { success: true, serviceCode: 'scImei', statusMessage: '490154203237518' } : { success: true, serviceCode: 'scUssd', statusMessage: 'Your balance is 12.40' }), 600)) }
      : pretendCall(number);
  void allGroups().then(async (known) => {
    if (known.length || asked.has('empty')) return;
    const hour = 3_600_000;
    const now = Date.now();
    const made: Array<[string, 'incoming' | 'outgoing', number, number]> = [['+1 555 0101', 'outgoing', 184_000, 2], ['+1 555 0101', 'outgoing', 0, 3], ['+1 555 0103', 'incoming', 0, 4], ['', 'incoming', 0, 26], ['555 987 654', 'incoming', 42_000, 27], ['+1 555 0107', 'outgoing', 3_723_000, 29], ['112', 'outgoing', 60_000, 74]];
    for (const [number, direction, duration, ago] of made) await addCall({ number, direction, duration, serviceId: 0, emergency: number === '112' }, false, now - ago * hour);
  });
  return pretend;
}
