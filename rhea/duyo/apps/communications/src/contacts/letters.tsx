/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { useRef, useState, type PointerEvent } from 'react';

interface Props {
  letters: string[];
  onJump: (letter: string) => void;
}

/** The letters along the edge: a finger on them moves the list to where they begin. */
function Letters({ letters, onJump }: Props) {
  const [at, setAt] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const point = (event: PointerEvent) => {
    const box = strip.current!.getBoundingClientRect();
    const index = Math.min(letters.length - 1, Math.max(0, Math.floor(((event.clientY - box.top) / box.height) * letters.length)));
    const letter = letters[index];
    if (letter === undefined || letter === at) return;
    setAt(letter);
    onJump(letter);
  };
  return (
    <div
      ref={strip}
      className="letters"
      aria-hidden="true"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        point(event);
      }}
      onPointerMove={(event) => at !== null && point(event)}
      onPointerUp={() => setAt(null)}
      onPointerCancel={() => setAt(null)}
    >
      {letters.map((letter) => (
        <span key={letter} data-here={letter === at || undefined}>
          {letter}
        </span>
      ))}
      {at !== null && <b className="letters-now">{at}</b>}
    </div>
  );
}

export const lettersPack = createPack('contacts', [
  adapt({
    name: 'Contacts.Letters',
    component: Letters,
    published: { letters: [] },
    events: { onJump: '' },
    props: (node) => ({ letters: node.letters, onJump: (value: string) => node.doJump({ value }) }),
  }),
]);
