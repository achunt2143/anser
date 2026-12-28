/* global ChromeUtils, Services */
'use strict';

/**
 * Rhea's keyboard, for programs that are not Rhea's, when Rhea is the shell of
 * a display server (see rhea_windows.js).
 *
 * The keyboard app types into "the focused field, wherever it is". For a page
 * the engine finds that field. A program's field is in another process, and
 * Evo, Pyxis's display server, talks to it: `TextFieldChanged` says what is
 * typed into, `TypeText` types. This stands between the two, so to the
 * keyboard a program's field is a field like any other, with suggestions and
 * the layout for its kind.
 *
 * It comes when a field of a program is touched. A button next to Home brings
 * it and puts it away, too: a program may open with its keyboard on a field
 * nobody wants to fill in, and some programs never speak of their fields (a
 * game, anything made for X11). Those get single keys.
 *
 * What a person types goes to Evo and nowhere else. Nothing here logs it.
 */
window.addEventListener('load', function() {
  if (Services.env.get('RHEA_IS_SHELL') !== '1') {
    return;
  }

  const { PyxisEcho } = ChromeUtils.importESModule(
    'resource://gre/actors/PyxisBridgeParent.sys.mjs'
  );
  const { RheaBus } = ChromeUtils.importESModule(
    'resource://gre/modules/RheaBus.sys.mjs'
  );

  // A program needs a moment to say what stands in its field after a key. In
  // that time what the key must have done is taken for true.
  const SETTLE = 250;
  // From one field to the next the keyboard stays where it is.
  const NEXT_FIELD = 150;
  // How far around the cursor the keyboard looks for words.
  const NEAR = 100;

  const evo = (method, params) => PyxisEcho.call('evo', method, params || {});
  const complain = e => console.warn('rhea_keyboard:', e.message || e);
  const bytes = text => new TextEncoder().encode(text).length;

  // What the keyboard app calls the kinds of fields.
  const KINDS = {
    digits: ['number', 'digit'],
    number: ['number', ''],
    phone: ['tel', ''],
    url: ['url', ''],
    email: ['email', ''],
    password: ['password', ''],
    pin: ['password', 'digit'],
    name: ['text', 'verbatim'],
    date: ['text', 'verbatim'],
    time: ['text', 'verbatim'],
    datetime: ['text', 'verbatim'],
    terminal: ['text', 'verbatim']
  };
  // Keys that are not letters, by the names both sides use.
  const KEYS = ['Backspace', 'Enter', 'Tab', 'Escape', 'Delete', 'Home', 'End',
    'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'PageUp', 'PageDown'];

  /** The field of a program, as Evo told of it. None: null. */
  let field = null;
  /** What stands in it, as far as we know, and the selection. */
  let content = { text: '', start: 0, end: 0 };
  /** What the program said last, while it is too early to believe it. */
  let news = null;
  let lastEdit = 0;
  let newsTimer = null;
  let goneTimer = null;
  let composing = '';
  /** Whether the keyboard is up for `field`. */
  let open = false;

  // ---- What stands in the field --------------------------------------------

  const contentOf = ({ before = '', selected = '', after = '' }) => ({
    text: before + selected + after,
    start: before.length,
    end: before.length + selected.length
  });

  /** The same, as far as a keyboard looks. */
  function isSame(a, b) {
    const near = ({ text, start, end }) => [
      text.slice(Math.max(0, start - NEAR), start),
      text.slice(start, end),
      text.slice(end, end + NEAR)
    ].join('\0');
    return near(a) === near(b);
  }

  /** Replaces a part of what we know, as the program is about to. */
  function replace(from, to, text) {
    const all = content.text;
    from = Math.max(0, from);
    to = Math.min(all.length, Math.max(from, to));
    const cursor = from + text.length;
    content = {
      text: all.slice(0, from) + text + all.slice(to),
      start: cursor,
      end: cursor
    };
  }

  function lastLetter(text) {
    const letters = [...text];
    return letters.length ? letters[letters.length - 1].length : 0;
  }

  /** What the keyboard app gets to know about the field. */
  function describe() {
    const isLong = field.multiline || content.text.includes('\n');
    let [inputType, inputMode] = KINDS[field.kind] ||
      [isLong ? 'textarea' : 'text', ''];
    if (!field.isKnown && inputType !== 'password' && !inputMode) {
      // Nobody tells what stands there: no word can be put right.
      inputMode = 'verbatim';
    }
    return {
      type: inputType === 'textarea' ? 'textarea' : 'input',
      inputType,
      inputMode,
      value: content.text,
      lang: '',
      max: '',
      min: '',
      name: '',
      selectionStart: content.start,
      selectionEnd: content.end,
      choices: null
    };
  }

  // ---- Typing ---------------------------------------------------------------

  function type(edit) {
    lastEdit = Date.now();
    // In this order they were made, in this order they go out: Echo keeps it.
    evo('TypeText', edit).catch(complain);
    if (news) {
      wait();
    }
  }

  function press(key) {
    if (!KEYS.includes(key)) {
      throw new Error('NotSupportedError');
    }
    const { start, end } = content;
    if (key === 'Backspace') {
      replace(start === end ?
        start - lastLetter(content.text.slice(0, start)) : start, end, '');
    } else if (key === 'Enter' && describe().inputType === 'textarea') {
      replace(start, end, '\n');
    }
    type({ key });
  }

  function insert(text) {
    if (field.isKnown) {
      replace(content.start, content.end, text);
    }
    type({ text });
  }

  // What a keyboard may do, by the names of AnserInputChild.sys.mjs. Those
  // with a result give it as a list.
  const EDITS = {
    SendKey(key) {
      if ([...key].length === 1) {
        insert(key);
      } else {
        press(key === 'BackSpace' ? 'Backspace' : key);
      }
    },
    Keydown(key) {
      EDITS.SendKey(key);
    },
    Keyup() {},
    DeleteBackward() {
      press('Backspace');
    },

    SetComposition(text, cursor) {
      composing = text || '';
      const upTo = composing.slice(0, cursor ?? composing.length);
      type({ preedit: composing, preedit_cursor: bytes(upTo) });
    },
    EndComposition(text) {
      const word = text || composing;
      composing = '';
      if (word) {
        insert(word);
      }
    },

    ReplaceSurroundingText(text, offset, length) {
      if (!field.isKnown) {
        // Only keys reach such a program.
        for (let i = 0; i < Math.min(length, -offset); i++) {
          type({ key: 'Backspace' });
        }
        type({ text });
        return;
      }
      const cursor = content.start;
      const all = content.text;
      const from = Math.max(0, cursor + offset);
      const to = Math.min(all.length, from + length);
      // A program takes away what is around its cursor. What lies between
      // the cursor and the place that is meant goes, and is written again.
      const before = all.slice(Math.min(from, cursor), cursor);
      const after = all.slice(cursor, Math.max(to, cursor));
      const written = all.slice(cursor, Math.max(from, cursor)) + text +
        all.slice(Math.min(to, cursor), cursor);
      replace(cursor - before.length, cursor + after.length, written);
      type({
        delete_before: bytes(before),
        delete_after: bytes(after),
        text: written
      });
    },
    ClearAll() {
      EDITS.ReplaceSurroundingText('', -content.start, content.text.length);
    },
    SetValue(value) {
      EDITS.ReplaceSurroundingText(value, -content.start, content.text.length);
    },

    GetText(offset, length) {
      return [content.text.substr(offset, length)];
    },
    GetSelectionRange() {
      return [content.start, content.end];
    },
    RemoveFocus() {
      // The program keeps its field. Touched again, it asks again.
      hide();
    }
  };

  // Where the engine has the page's side of a field, this is the program's.
  const program = {
    async sendQuery(name, { method, args }) {
      if (name !== 'edit' || !field || !Object.hasOwn(EDITS, method)) {
        throw new Error('NoInputContext');
      }
      return EDITS[method](...args) ?? [];
    }
  };

  // ---- The keyboard comes and goes --------------------------------------------

  const button = document.createElement('button');
  button.id = 'software-keyboard-button';
  button.hidden = true;

  function setOpen(isOpen) {
    open = isOpen;
    button.dataset.icon = isOpen ? 'dismiss-keyboard' : 'keyboard';
    button.dataset.l10nId = isOpen ? 'rheaKeyboardHide' : 'rheaKeyboardShow';
  }

  function show() {
    setOpen(true);
    RheaBus.inputFocused(program, describe());
  }

  function hide() {
    if (open) {
      setOpen(false);
      RheaBus.inputFocused(program, null);
    }
  }

  function forget() {
    clearTimeout(newsTimer);
    clearTimeout(goneTimer);
    field = news = null;
    content = { text: '', start: 0, end: 0 };
    composing = '';
    hide();
  }

  /** Believe the news as soon as the program had time for the last key. */
  function wait() {
    clearTimeout(newsTimer);
    newsTimer = setTimeout(believe,
      Math.max(0, lastEdit + SETTLE - Date.now()));
  }

  function believe() {
    clearTimeout(newsTimer);
    if (!news || !field) {
      return;
    }
    const known = content;
    content = news;
    news = null;
    if (open && !isSame(known, content)) {
      // Another place in the text, or the program changed it by itself.
      show();
    }
  }

  function changed(told) {
    clearTimeout(goneTimer);
    if (!told.active) {
      goneTimer = setTimeout(forget, NEXT_FIELD);
      return;
    }
    const isKnown = typeof told.before === 'string';
    const isNew = !field || told.window_id !== field.window_id ||
      told.kind !== field.kind || isKnown !== field.isKnown;
    field = {
      window_id: told.window_id,
      kind: told.kind,
      multiline: told.multiline,
      isKnown
    };
    news = contentOf(told);
    if (isNew || !open) {
      content = news;
      news = null;
      composing = '';
      if (open || told.asked) {
        show();
      }
    } else if (isSame(news, content)) {
      believe();
    } else {
      wait();
    }
  }

  PyxisEcho.listen((service, event, body) => {
    if (service === 'evo' && event === 'TextFieldChanged' && body) {
      changed(body);
    }
  });

  // ---- The button --------------------------------------------------------------

  setOpen(false);
  document.getElementById('software-buttons').appendChild(button);
  // Like Home's: a finger on it takes the keyboard from nobody.
  button.addEventListener('mousedown', event => event.preventDefault());
  button.addEventListener('click', () => {
    if (open) {
      hide();
      return;
    }
    // No field that we know of. Keys may still do something.
    field = field || { kind: 'terminal', isKnown: false };
    show();
  });

  window.addEventListener('rhea-program', ({ detail: isInFront }) => {
    button.hidden = !isInFront;
    if (!isInFront) {
      forget();
    }
  });

  /** Evo may start later than Rhea, or again. */
  function offer() {
    evo('SetOnScreenKeyboard', { enabled: true })
      .catch(() => setTimeout(offer, 2000));
  }
  offer();

  // For tests, and for looking into it by hand.
  window.RheaKeyboard = {
    get field() { return field; },
    get content() { return content; },
    get isOpen() { return open; }
  };
});
