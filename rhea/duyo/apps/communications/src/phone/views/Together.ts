import { dataOf } from '#kit';
import type { Call } from '#kit/calls/calling.js';
import { act, idOf, numberOf } from '#kit/calls/running.js';
import { view, type Component } from '@duyojs/duyo';

import { callerOf, numberText } from './Row.js';
import spec from './Together.view.json';
import type { CodeBehind } from './Together.view.gen.js';

/** Who takes part in a conference. Each one can be spoken with alone, or sent away. */
export default view(spec, {
  create() {
    this.inherited();
    this.callsChanged();
  },
  callsChanged() {
    const calls = this.calls as Call[];
    if (!this.$.body) return;
    this.$.header.setContent(`Conference (${calls.length})`);
    this.$.body.destroyComponents();
    this.$.body.createComponents(
      calls.map((call) => {
        const name = callerOf({ number: numberOf(call) });
        return {
          kind: 'rhea.Item',
          content: name,
          detail: numberText(numberOf(call)),
          components: [
            { kind: 'Kit.RoundButton', icon: 'call-out', label: `Speak with ${name} alone`, data: idOf(call), ontap: 'splitTapped' },
            { kind: 'Kit.RoundButton', icon: 'end-call', label: `End the call with ${name}`, data: idOf(call), ontap: 'endTapped' },
          ],
        };
      }),
      { owner: this },
    );
  },
  callOf(sender: Component): Call | undefined {
    return (this.calls as Call[]).find((call) => idOf(call) === dataOf<string>(sender));
  },
  splitTapped(sender: Component) {
    const call = this.callOf(sender);
    if (call) void act.split(call).then(() => this.doClosed({}), () => this.doTrouble({}));
    return true;
  },
  endTapped(sender: Component) {
    const call = this.callOf(sender);
    if (call) act.endLine({ id: idOf(call), calls: [call], state: call.state, together: false });
    return true;
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
