/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { Glyph } from '@duyojs/duyo/rhea';

export interface Addressee {
  /** The number or the address. */
  id: string;
  name: string;
  /** Nothing can be sent there. */
  wrong?: boolean;
}

interface ToProps {
  label: string;
  placeholder: string;
  inputMode: 'tel' | 'email';
  people: Addressee[];
  words: string;
  onWords: (value: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onContacts: () => void;
}

/** Whom a message is for: people one after the other, and what is being typed. */
function To({ label, placeholder, inputMode, people, words, onWords, onAdd, onRemove, onContacts }: ToProps) {
  return (
    <div className="to">
      <div>
        {!placeholder && <span className="to-label">{label}</span>}
        {people.map(({ id, name, wrong }) => (
          <button key={id} type="button" className="to-person" data-wrong={wrong || undefined} aria-label={`Remove ${name}`} onClick={() => onRemove(id)}>
            <span>{name}</span>
            <Glyph name="close" size={14} />
          </button>
        ))}
        <input
          type="text"
          inputMode={inputMode}
          autoCapitalize="none"
          aria-label={label}
          placeholder={people.length && placeholder ? 'Somebody else' : placeholder}
          value={words}
          onChange={(event) => onWords(event.target.value)}
          onBlur={onAdd}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',' || event.key === ';') {
              event.preventDefault();
              onAdd();
            } else if (event.key === 'Backspace' && !words && people.length) onRemove(people[people.length - 1]!.id);
          }}
        />
      </div>
      <button type="button" className="to-contacts" aria-label={label === 'To' ? 'Contacts' : `Contacts for ${label}`} onMouseDown={(event) => event.preventDefault()} onClick={onContacts}>
        <Glyph name="people" size={24} />
      </button>
    </div>
  );
}

export const toPack = createPack('kit-to', [
  adapt({
    name: 'Kit.To',
    component: To,
    published: { label: 'To', placeholder: '', inputMode: 'email', people: [], words: '' },
    events: { onWords: '', onAdd: '', onRemove: '', onContacts: '' },
    props: (node) => ({
      label: node.label,
      placeholder: node.placeholder,
      inputMode: node.inputMode as 'tel' | 'email',
      people: node.people,
      words: node.words,
      onWords: (value: string) => (node.setWords(value), node.doWords({ value })),
      onAdd: () => node.doAdd({}),
      onRemove: (value: string) => node.doRemove({ value }),
      onContacts: () => node.doContacts({}),
    }),
  }),
]);
