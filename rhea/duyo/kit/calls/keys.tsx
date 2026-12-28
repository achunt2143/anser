/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { Glyph } from '@duyojs/duyo/rhea';
import { useEffect, useRef, useState, type PointerEvent } from 'react';

const KEYS: Array<[string, string]> = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['*', ','], ['0', '+'], ['#', '']];
const NAMES: Record<string, string> = { '*': 'star', '#': 'hash' };
/** So long a finger stays on a key that means something else then. */
const HOLD_MS = 400;

interface KeysProps {
  /** Whether a long press on 1 calls the voicemail, which the key then shows. */
  voicemail: boolean;
  onPress: (key: string) => void;
  onHold: (key: string) => void;
  onRelease: (key: string) => void;
}

/** The twelve keys of a phone. One at a time, as long as a finger is on it. */
function Keys({ voicemail, onPress, onHold, onRelease }: KeysProps) {
  const [down, setDown] = useState<string | null>(null);
  const now = useRef<{ key: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const release = useRef(onRelease);
  release.current = onRelease;
  const up = () => {
    if (!now.current) return;
    clearTimeout(now.current.timer);
    const { key } = now.current;
    now.current = null;
    setDown(null);
    release.current(key);
  };
  // A key that goes away under the finger must not sound on.
  useEffect(() => () => {
    if (now.current) (clearTimeout(now.current.timer), release.current(now.current.key));
  }, []);
  const press = (key: string) => (event: PointerEvent) => {
    if (now.current || event.button > 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    now.current = { key, timer: setTimeout(() => onHold(key), HOLD_MS) };
    setDown(key);
    onPress(key);
  };
  return (
    <div className="keys" onContextMenu={(event) => event.preventDefault()}>
      {KEYS.map(([key, letters]) => (
        <button
          key={key}
          type="button"
          className="key"
          aria-label={NAMES[key] ?? key}
          data-down={down === key || undefined}
          onPointerDown={press(key)}
          onPointerUp={up}
          onPointerCancel={up}
          // From a keyboard or a screen reader there is no pointer.
          onClick={(event) => event.detail === 0 && (onPress(key), onRelease(key))}
        >
          <b>{key}</b>
          <small>{key === '1' && voicemail ? <Glyph name="voicemail" size={24} /> : letters}</small>
        </button>
      ))}
    </div>
  );
}

interface NumberProps {
  number: string;
  /** Before which digit the next one goes; `null` for the end. */
  at: number | null;
  onPlace: (at: number | null) => void;
}

/** The number that is dialled. It gets smaller as it grows; a finger on a digit puts the mark before it. */
function DialledNumber({ number, at, onPlace }: NumberProps) {
  const digits = [...number];
  const size = Math.max(24, Math.min(44, Math.floor(460 / Math.max(1, digits.length))));
  return (
    <div className="dialled" style={{ fontSize: size }} role="textbox" aria-readonly="true" aria-label="Number" onClick={() => onPlace(null)}>
      {digits.map((digit, index) => (
        <span
          key={index}
          data-at={index === at || undefined}
          onClick={(event) => {
            event.stopPropagation();
            onPlace(index);
          }}
        >
          {digit}
        </span>
      ))}
      {digits.length > 0 && at === null && <i />}
    </div>
  );
}

export const keysPack = createPack('kit-calls', [
  adapt({
    name: 'Kit.Keys',
    component: Keys,
    published: { voicemail: false },
    events: { onPress: '', onHold: '', onRelease: '' },
    props: (node) => ({ voicemail: node.voicemail, onPress: (value: string) => node.doPress({ value }), onHold: (value: string) => node.doHold({ value }), onRelease: (value: string) => node.doRelease({ value }) }),
  }),
  adapt({
    name: 'Kit.Number',
    component: DialledNumber,
    published: { number: '', at: null as number | null },
    events: { onPlace: '' },
    props: (node) => ({ number: node.number, at: node.at, onPlace: (value: number | null) => node.doPlace({ value }) }),
  }),
]);
