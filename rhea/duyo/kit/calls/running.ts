import { telephony, type Call, type Telephony } from './calling.js';

/** The calls that go on now, as the user sees them: one line for each, and one for those that were put together. */
export interface Line {
  id: string;
  calls: Call[];
  state: string;
  together: boolean;
}

interface Group extends EventTarget {
  calls: Call[];
  state: string;
  add(...calls: Call[]): Promise<void>;
  remove(call: Call): Promise<void>;
  hangUp(): Promise<void>;
  hold(): Promise<void>;
  resume(): Promise<void>;
}

type Running = Telephony & { conferenceGroup: Group; active: Call | Group | null; muted: boolean; speakerEnabled: boolean };
type Doing = Call & { answer(): Promise<void>; hangUp(): Promise<void>; hold(): Promise<void>; resume(): Promise<void> };

const running = (): Running | null => telephony() as Running | null;
const ids = new WeakMap<Call, string>();
let last = 0;
export const idOf = (call: Call): string => {
  if (!ids.has(call)) ids.set(call, `call-${++last}`);
  return ids.get(call)!;
};

export const numberOf = (call: Call): string => call.secondId?.number || call.id.number || '';

export function lines(): Line[] {
  const now = running();
  if (!now) return [];
  const together = now.conferenceGroup?.calls ?? [];
  return [...(together.length ? [{ id: 'together', calls: [...together], state: now.conferenceGroup.state, together: true }] : []), ...now.calls.filter(({ state }) => state !== 'disconnected').map((call) => ({ id: idOf(call), calls: [call], state: call.state, together: false }))];
}

/** Somebody who calls while another call goes on. */
export const waiting = (all = lines()): Line | null => (all.length > 1 ? (all.find(({ state }) => state === 'incoming') ?? null) : null);

const doing = (line: Line) => line.calls[0] as Doing;
const isActive = ({ state }: Line) => ['dialing', 'alerting', 'connected'].includes(state);

/** Everything the buttons, a headset and a car's handsfree can do. */
export const act = {
  answer: () => void lines().filter(({ state }) => state === 'incoming').slice(0, 1).map((line) => doing(line).answer()),
  /** The one that is spoken with, else the only one, else the one that came last. */
  end(): void {
    const all = lines();
    const line = all.find(isActive) ?? all.at(-1);
    if (line) this.endLine(line);
  },
  endLine: (line: Line) => void (line.together ? running()!.conferenceGroup.hangUp() : doing(line).hangUp()),
  /** Holds the one that goes on, and takes the other. */
  answerAndHold(): void {
    const line = waiting();
    if (line) void doing(line).answer(); // the phone holds the other one
  },
  answerAndEnd(): void {
    const all = lines();
    const next = waiting(all);
    const before = all.find((line) => line !== next);
    if (!next || !before) return;
    const answer = () => void doing(next).answer();
    if (before.together) void running()!.conferenceGroup.hangUp().then(answer);
    else {
      doing(before).addEventListener('disconnected', answer, { once: true });
      this.endLine(before);
    }
  },
  ignore(): void {
    const line = waiting();
    if (line) this.endLine(line);
  },
  /** Holds the call or goes on with it; with two calls, changes from one to the other. */
  swap(): void {
    const all = lines();
    if (waiting(all) || !all.length || all.some(({ state }) => state === 'incoming')) return;
    const now = running()!;
    const active = now.active as Group | Doing | null;
    if (active) void active.hold();
    else void (all[0]!.together ? now.conferenceGroup : doing(all[0]!)).resume();
  },
  merge(): Promise<void> {
    const now = running()!;
    return now.conferenceGroup.calls.length ? now.conferenceGroup.add(now.calls[0]!) : now.conferenceGroup.add(now.calls[0]!, now.calls[1]!);
  },
  split: (call: Call): Promise<void> => running()!.conferenceGroup.remove(call),
  mute: (on: boolean) => void (running()!.muted = on),
  speaker: (on: boolean) => void (running()!.speakerEnabled = on),
};
export const soundNow = () => ({ muted: running()?.muted ?? false, speaker: running()?.speakerEnabled ?? false });

const STATES = ['statechange', 'groupchange'];
/** Tells of everything that changes with the calls. `ended` gets each one that is over. Returns how to stop. */
export function followCalls(changed: () => void, ended: (call: Call) => void): () => void {
  const now = running();
  if (!now) return () => {};
  const followed = new Set<Call>();
  const moved = (event: Event) => {
    const call = event.currentTarget as Call;
    if (call.state === 'disconnected' && followed.delete(call)) {
      for (const type of STATES) call.removeEventListener(type, moved);
      ended(call);
    }
    changed();
  };
  const look = () => {
    for (const { calls } of lines()) {
      for (const call of calls) {
        if (followed.has(call)) continue;
        followed.add(call);
        for (const type of STATES) call.addEventListener(type, moved);
      }
    }
    changed();
  };
  now.addEventListener('callschanged', look);
  for (const type of ['callschanged', 'statechange']) now.conferenceGroup?.addEventListener(type, look);
  look();
  return () => {
    now.removeEventListener('callschanged', look);
    for (const type of ['callschanged', 'statechange']) now.conferenceGroup?.removeEventListener(type, look);
    for (const call of followed) for (const type of STATES) call.removeEventListener(type, moved);
  };
}

/** The commands of a handsfree, as the Bluetooth standard writes them. `key` presses one. */
export function carAsks(command: string, key: (key: string) => void): void {
  const single = lines().length === 1;
  if (command === 'CHUP') act.end();
  else if (command === 'ATA') act.answer();
  else if (command === 'CHLD=0') for (const line of lines()) line.state === 'held' || (line.state === 'incoming' && !single) ? act.endLine(line) : undefined;
  else if (command === 'CHLD=1') single ? act.end() : waiting() ? act.answerAndEnd() : act.end();
  else if (command === 'CHLD=2') waiting() ? act.answerAndHold() : act.swap();
  else if (command === 'CHLD=3') void act.merge().catch(() => {});
  else if (command.startsWith('VTS')) key(command.slice(4));
}

let pressed = 0;
/** The button of a headset: takes a call or ends it. Held for a second it is meant for something else. */
export function headsetAsks(what: string): void {
  if (what === 'headset-button-press') pressed = Date.now();
  else if (what === 'headset-button-release' && Date.now() - pressed <= 1000) {
    if (waiting()) act.answerAndHold();
    else if (lines().some(isActive)) act.end();
    else act.answer();
  }
}
