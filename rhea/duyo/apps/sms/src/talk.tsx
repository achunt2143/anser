/** @jsxRuntime automatic @jsxImportSource react */
import { dayText, timeText } from '#kit';
import { adapt, createPack } from '@duyojs/duyo/react';
import { Glyph } from '@duyojs/duyo/rhea';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';

import { partsOf } from './links.js';
import type { Message } from './store.js';

const outgoing = ({ delivery }: Message) => delivery !== 'received';
const day = (message: Message) => new Date(message.timestamp).toDateString();

interface TalkProps {
  messages: Message[];
  /** Whether they can be ticked, and which ones are. */
  choosing: boolean;
  chosen: number[];
  onLink: (link: { kind: string; to: string }) => void;
  onOptions: (id: number) => void;
  onPick: (id: number) => void;
}

/** So many are drawn at first, and again so many each time the beginning comes near. */
const STEP = 60;

function State({ message }: { message: Message }) {
  const { delivery, deliveryStatus } = message;
  if (delivery === 'sending') return <span>Sending…</span>;
  if (delivery === 'error') {
    return (
      <span className="talk-failed">
        <Glyph name="alert" size={16} /> Not sent
      </span>
    );
  }
  return <>{deliveryStatus === 'success' && outgoing(message) && <Glyph name="tick" size={16} />}</>;
}

/** A conversation: what came from the left, what went from the right, under the days. */
function Talk({ messages, choosing, chosen, onLink, onOptions, onPick }: TalkProps) {
  const [shown, setShown] = useState(STEP);
  const box = useRef<HTMLDivElement>(null);
  const before = useRef({ height: 0, last: 0, atEnd: true });
  const from = Math.max(0, messages.length - shown);
  const last = messages[messages.length - 1];

  // The end stays in sight when something is added; the place stays when older ones appear above it.
  useLayoutEffect(() => {
    const element = box.current!;
    const { height, last: known, atEnd } = before.current;
    if (last && last.id !== known && (atEnd || !known || outgoing(last))) element.scrollTop = element.scrollHeight;
    else if (height && element.scrollTop < 400 && !atEnd) element.scrollTop += element.scrollHeight - height;
    before.current = { height: element.scrollHeight, last: last?.id ?? 0, atEnd: element.scrollHeight - element.scrollTop - element.clientHeight < 60 };
  }, [last?.id, from]);

  // The keyboard takes half the screen: what was read last is still there.
  useLayoutEffect(() => {
    const element = box.current!;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => before.current.atEnd && (element.scrollTop = element.scrollHeight));
    observer?.observe(element);
    return () => observer?.disconnect();
  }, []);

  const scrolled = () => {
    const element = box.current!;
    before.current.atEnd = element.scrollHeight - element.scrollTop - element.clientHeight < 60;
    before.current.height = element.scrollHeight;
    if (element.scrollTop < 300 && from > 0) setShown((count) => count + STEP);
  };
  const tapped = (event: MouseEvent, message: Message) => {
    const link = (event.target as HTMLElement).closest<HTMLElement>('[data-link]');
    if (choosing) onPick(message.id);
    else if (link) onLink({ kind: link.dataset['link']!, to: link.dataset['to']! });
    else if (message.delivery === 'error') onOptions(message.id);
  };

  return (
    <div className="talk" ref={box} onScroll={scrolled} data-choosing={choosing || undefined}>
      {messages.slice(from).map((message, index, list) => (
        <div key={message.id} className="talk-row">
          {(index === 0 || day(list[index - 1]!) !== day(message)) && <h2 className="rhea-subheader talk-day">{dayText(new Date(message.timestamp))}</h2>}
          <div
            className="talk-message"
            data-mine={outgoing(message) || undefined}
            role={choosing ? 'checkbox' : undefined}
            aria-checked={choosing ? chosen.includes(message.id) : undefined}
            onClick={(event) => tapped(event, message)}
            onContextMenu={(event) => {
              event.preventDefault();
              if (!choosing) onOptions(message.id);
            }}
          >
            <p>
              {partsOf(message.body).map(({ text, link }, place) =>
                link ? (
                  <a key={place} role="link" tabIndex={0} data-link={link.kind} data-to={link.to}>
                    {text}
                  </a>
                ) : (
                  text
                ),
              )}
            </p>
            <footer>
              <State message={message} />
              <time>{timeText(new Date(message.timestamp))}</time>
            </footer>
          </div>
        </div>
      ))}
    </div>
  );
}

interface ComposerProps {
  value: string;
  /** `12/2`: letters left in the second part. */
  counter: string;
  ready: boolean;
  onType: (value: string) => void;
  onSend: () => void;
}

/** Where a message is written. It grows with its text, up to a third of the screen. */
function Composer({ value, counter, ready, onType, onSend }: ComposerProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = field.current!;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);
  return (
    <div className="composer">
      <textarea ref={field} rows={1} aria-label="Message" placeholder="Message" value={value} onChange={(event) => onType(event.target.value)} />
      <div>
        {/* The keyboard stays when the button is pressed. */}
        <button type="button" aria-label="Send" disabled={!ready} onMouseDown={(event) => event.preventDefault()} onClick={onSend}>
          <Glyph name="send" size={24} />
        </button>
        {counter && <small>{counter}</small>}
      </div>
    </div>
  );
}

interface ToProps {
  people: Array<{ number: string; name: string }>;
  words: string;
  onWords: (value: string) => void;
  onAdd: () => void;
  onRemove: (number: string) => void;
  onContacts: () => void;
}

/** Whom a new message is for: names and numbers, one after the other. */
function To({ people, words, onWords, onAdd, onRemove, onContacts }: ToProps) {
  return (
    <div className="to">
      <div>
        {people.map(({ number, name }) => (
          <button key={number} type="button" className="to-person" aria-label={`Remove ${name}`} onClick={() => onRemove(number)}>
            {name}
            <Glyph name="close" size={14} />
          </button>
        ))}
        <input
          type="text"
          inputMode="tel"
          aria-label="To"
          placeholder={people.length ? 'Somebody else' : 'To: name or number'}
          value={words}
          onChange={(event) => onWords(event.target.value)}
          onBlur={onAdd}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',' || event.key === ';') {
              event.preventDefault();
              onAdd();
            } else if (event.key === 'Backspace' && !words && people.length) onRemove(people[people.length - 1]!.number);
          }}
        />
      </div>
      <button type="button" className="to-contacts" aria-label="Contacts" onMouseDown={(event) => event.preventDefault()} onClick={onContacts}>
        <Glyph name="people" size={24} />
      </button>
    </div>
  );
}

export const talkPack = createPack('messages', [
  adapt({
    name: 'Messages.Talk',
    component: Talk,
    published: { messages: [], choosing: false, chosen: [] },
    events: { onLink: '', onOptions: '', onPick: '' },
    props: (node) => ({
      messages: node.messages,
      choosing: node.choosing,
      chosen: node.chosen,
      onLink: (value: object) => node.doLink({ value }),
      onOptions: (value: number) => node.doOptions({ value }),
      onPick: (value: number) => node.doPick({ value }),
    }),
  }),
  adapt({
    name: 'Messages.Composer',
    component: Composer,
    published: { value: '', counter: '', ready: false },
    events: { onType: '', onSend: '' },
    props: (node) => ({ value: node.value, counter: node.counter, ready: node.ready, onType: (value: string) => (node.setValue(value), node.doType({ value })), onSend: () => node.doSend({}) }),
  }),
  adapt({
    name: 'Messages.To',
    component: To,
    published: { people: [], words: '' },
    events: { onWords: '', onAdd: '', onRemove: '', onContacts: '' },
    props: (node) => ({
      people: node.people,
      words: node.words,
      onWords: (value: string) => (node.setWords(value), node.doWords({ value })),
      onAdd: () => node.doAdd({}),
      onRemove: (value: string) => node.doRemove({ value }),
      onContacts: () => node.doContacts({}),
    }),
  }),
]);
