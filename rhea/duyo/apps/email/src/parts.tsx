/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { Glyph } from '@duyojs/duyo/rhea';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';

import type { Body, Header, Peep } from './engine.js';
import { nameOf, piecesOf, subjectOf, whenIn, whenLong } from './model.js';

/** What no other app has: the list of messages, and the paper that one is written on. */

// ---- The list --------------------------------------------------------------------------------------------------------

export interface Line {
  id: string;
  header: Header;
  who: string;
  subject: string;
  snippet: string;
  /** Nobody has read it yet; what one writes oneself is no news. */
  fresh: boolean;
}

interface ListProps {
  lines: Line[];
  /** What is looked for, to be marked where it was found. */
  words: string;
  chosen: Set<string> | null;
  /** Counts up to have the list begin at its top again. */
  top: number;
  onOpen: (line: Line) => void;
  onHold: (line: Line) => void;
  /** Which lines are in sight, and those around them. */
  onSight: (from: number, to: number) => void;
}

/** Each is as high as the next, so a folder of ten thousand costs no more than one of ten. The same number is in email.css. */
export const LINE = 96;
const AROUND = 8;

function Marked({ text, words }: { text: string; words: string }) {
  const at = words ? text.toLowerCase().indexOf(words.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + words.length)}</mark>
      {text.slice(at + words.length)}
    </>
  );
}

function Row({ line, top, words, chosen, onOpen, onHold }: { line: Line; top: number } & Pick<ListProps, 'words' | 'chosen' | 'onOpen' | 'onHold'>) {
  const { header, who, subject, snippet, fresh } = line;
  const state = header.sendStatus?.state;
  const says = [
    fresh && 'Unread',
    state === 'error' && 'Not sent',
    state === 'sending' && 'Sending',
    who,
    subject,
    whenIn(header.date),
    header.isStarred && 'starred',
    header.hasAttachments && 'with attachments',
    snippet,
  ];
  return (
    <button
      type="button"
      className="mail-line"
      style={{ top }}
      aria-label={says.filter(Boolean).join(', ')}
      role={chosen ? 'checkbox' : undefined}
      aria-checked={chosen ? chosen.has(line.id) : undefined}
      data-new={fresh ? '' : undefined}
      onClick={() => onOpen(line)}
      onContextMenu={(event) => {
        event.preventDefault();
        onHold(line);
      }}
    >
      {chosen && (
        <i className="mail-tick">
          <Glyph name="tick" size={18} />
        </i>
      )}
      <span className="mail-who">
        <b>
          <Marked text={who} words={words} />
        </b>
        {(header.isRepliedTo || header.isForwarded) && <Glyph name={header.isRepliedTo ? 'reply' : 'forward'} size={14} />}
        <time>{whenIn(header.date)}</time>
      </span>
      <span className="mail-subject">
        <span>
          <Marked text={subject} words={words} />
        </span>
        {state === 'error' && <Glyph name="alert" size={18} />}
        {state === 'sending' && <Glyph name="refresh" size={18} />}
        {header.hasAttachments && <Glyph name="attach" size={18} />}
        {header.isStarred && (
          <i>
            <Glyph name="star-on" size={18} />
          </i>
        )}
      </span>
      <span className="mail-snippet">
        <Marked text={snippet} words={words} />
      </span>
    </button>
  );
}

/** What scrolls `element`. */
function scrollerOf(element: HTMLElement): HTMLElement {
  let one = element.parentElement!;
  while (one.parentElement && !/auto|scroll/.test(getComputedStyle(one).overflowY)) one = one.parentElement;
  return one;
}

function List({ lines, words, chosen, top, onOpen, onHold, onSight }: ListProps) {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState({ from: 0, to: 2 * AROUND });
  const look = () => {
    const scroller = scrollerOf(box.current!);
    const top = Math.max(0, scroller.getBoundingClientRect().top - box.current!.getBoundingClientRect().top);
    const first = Math.floor(top / LINE);
    const last = Math.ceil((top + scroller.clientHeight) / LINE);
    const next = { from: Math.max(0, first - AROUND), to: last + AROUND };
    setSeen((now) => (now.from === next.from && now.to === next.to ? now : next));
  };
  useLayoutEffect(() => {
    const scroller = scrollerOf(box.current!);
    look();
    scroller.addEventListener('scroll', look, { passive: true });
    addEventListener('resize', look);
    return () => {
      scroller.removeEventListener('scroll', look);
      removeEventListener('resize', look);
    };
  }, []);
  useLayoutEffect(() => {
    scrollerOf(box.current!).scrollTop = 0;
    look();
  }, [top]);
  const to = Math.min(lines.length, seen.to);
  // While it rushes by, nothing has to be fetched for it.
  useEffect(() => {
    if (!to) return;
    const timer = setTimeout(() => onSight(seen.from, to), 120);
    return () => clearTimeout(timer);
  }, [seen.from, to]);
  return (
    <div ref={box} className="mail-lines" role={chosen ? 'group' : 'list'} aria-label="Messages" data-choosing={chosen ? '' : undefined} style={{ height: lines.length * LINE }}>
      {lines.slice(seen.from, to).map((line, at) => {
        const row = <Row {...{ line, words, chosen, onOpen, onHold }} top={(seen.from + at) * LINE} />;
        return chosen ? (
          <Fragment key={line.id}>{row}</Fragment>
        ) : (
          <div key={line.id} role="listitem">
            {row}
          </div>
        );
      })}
    </div>
  );
}

// ---- What is written -------------------------------------------------------------------------------------------------

export type Link = { url: string; text: string };

interface PaperProps {
  body: Body | null;
  /** Counts the changes of `body`, which stays the same object: that alone has it drawn again. */
  turn: number;
  /** Whether pictures from the web may be fetched. */
  open: boolean;
  linkify: (text: string, doc: Document) => Node[];
  linkifyHtml: (doc: Document) => void;
  onLink: (link: Link) => void;
}

function Words({ text, linkify, onLink }: { text: string } & Pick<PaperProps, 'linkify' | 'onLink'>) {
  return (
    <>
      {linkify(text, document).map((node, at) => {
        const says = node.textContent ?? '';
        const url = node instanceof Element && node.getAttribute('ext-href');
        if (!url) return says;
        const go = (event: MouseEvent) => {
          event.preventDefault();
          onLink({ url, text: says });
        };
        return (
          <a key={at} href={url} onClick={go}>
            {says}
          </a>
        );
      })}
    </>
  );
}

function Plain({ content, linkify, onLink }: { content: Array<number | string> } & Pick<PaperProps, 'linkify' | 'onLink'>) {
  return (
    <div className="mail-plain">
      {piecesOf(content).map(({ kind, depth, text }, at) => (
        <p key={at} data-kind={kind} data-depth={depth ? Math.min(depth, 5) : undefined}>
          <Words {...{ text, linkify, onLink }} />
        </p>
      ))}
    </div>
  );
}

/** Nothing in a mail runs, and nothing is fetched for it unasked: the engine takes such things out, and this frame would not let them. */
const page = (html: string, open: boolean): string => `<!doctype html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src blob: data:${open ? ' http: https:' : ''}">
<meta name="referrer" content="no-referrer">
<style>
html, body { margin: 0; overflow: hidden; background: #fff; color: #14232b; font: 16px/1.4 'Fira Sans', sans-serif; overflow-wrap: break-word; touch-action: pan-x pan-y; }
body { padding: 12px; }
blockquote { margin: 0; padding-inline-start: 8px; border-inline-start: 2px solid #8b9aa3; }
pre { white-space: pre-wrap; }
.moz-external-link { color: #006b85; text-decoration: underline; cursor: pointer; }
.moz-external-image, .moz-embedded-image { min-width: 16px; min-height: 16px; background: #e3eaee; }
</style></head><body>${html}</body></html>`;

/** A mail made for a wide window is made as small as the phone. Two taps or two fingers make it larger. */
function Page({ html, body, open, linkifyHtml, onLink }: { html: string } & Omit<PaperProps, 'linkify' | 'body' | 'turn'> & { body: Body }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const size = useRef({ width: 0, height: 0, fit: 1, scale: 0 });
  const pictures = body.embeddedImagesDownloaded;

  useLayoutEffect(() => {
    const doc = frame.current!.contentDocument!;
    doc.open();
    doc.write(page(html, open));
    doc.close();
    linkifyHtml(doc);
    const now = size.current;
    now.scale = 0;
    const lay = () => {
      const inner = frame.current;
      if (!inner || !box.current) return;
      const { scale } = now;
      inner.style.width = `${now.width}px`;
      inner.style.height = `${now.height}px`;
      inner.style.transform = `scale(${scale || now.fit})`;
      box.current.style.height = `${Math.ceil(now.height * (scale || now.fit))}px`;
    };
    const measure = () => {
      const room = box.current?.clientWidth ?? 0;
      if (!room || !doc.body) return;
      frame.current!.style.width = `${room}px`;
      now.width = Math.max(room, doc.documentElement.scrollWidth, doc.body.scrollWidth);
      frame.current!.style.width = `${now.width}px`;
      now.height = Math.max(doc.body.scrollHeight, doc.body.offsetHeight);
      now.fit = room / now.width;
      lay();
    };
    /** `x` and `y` within the mail stay where they are on the screen. */
    const zoom = (to: number, x: number, y: number) => {
      const before = now.scale || now.fit;
      const after = Math.max(now.fit, to);
      if (after === before) return;
      now.scale = after === now.fit ? 0 : after;
      lay();
      box.current!.scrollLeft += x * (after - before);
      box.current!.closest('.rhea-page')?.scrollBy(0, y * (after - before));
    };
    const steps = () => [now.fit, 1, 2].filter((step, at, all) => step >= now.fit && all.indexOf(step) === at);
    const step = (by: 1 | -1): number => {
      const scale = now.scale || now.fit;
      const all = steps();
      return (by > 0 ? all.find((one) => one > scale + 0.01) : all.filter((one) => one < scale - 0.01).pop()) ?? scale;
    };
    let tapped = 0;
    let fingers = 0;
    const between = ({ touches: [a, b] }: TouchEvent) => Math.hypot(a!.clientX - b!.clientX, a!.clientY - b!.clientY);
    const click = (event: globalThis.MouseEvent) => {
      const link = (event.target as Element).closest?.('[ext-href]');
      if (link) return onLink({ url: link.getAttribute('ext-href')!, text: link.textContent ?? '' });
      if (event.timeStamp - tapped < 300) {
        tapped = 0;
        const larger = step(1);
        zoom(larger === (now.scale || now.fit) ? now.fit : larger, event.clientX, event.clientY);
      } else tapped = event.timeStamp;
    };
    const touched = (event: TouchEvent) => void (fingers = event.touches.length === 2 ? between(event) : 0);
    const moved = (event: TouchEvent) => {
      if (!fingers || event.touches.length !== 2) return;
      const spread = between(event) / fingers;
      if (spread < 0.85 || spread > 1.2) {
        const { clientX: x, clientY: y } = event.touches[0]!;
        fingers = 0;
        zoom(step(spread > 1 ? 1 : -1), x, y);
      }
    };
    doc.addEventListener('click', click);
    doc.addEventListener('touchstart', touched, { passive: true });
    doc.addEventListener('touchmove', moved, { passive: true });
    if (pictures) body.showEmbeddedImages(doc.body, measure);
    if (open) body.showExternalImages(doc.body, measure);
    measure();
    const again = setTimeout(measure, 300);
    const watching = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watching?.observe(box.current!);
    return () => {
      clearTimeout(again);
      watching?.disconnect();
    };
  }, [html, open, pictures]);
  return (
    <div className="mail-page" ref={box}>
      <iframe ref={frame} title="Message" sandbox="allow-same-origin" />
    </div>
  );
}

function Paper({ body, open, linkify, linkifyHtml, onLink }: PaperProps) {
  if (!body) return null;
  return (
    <div className="mail-paper">
      {body.bodyReps.map((rep, at) => {
        if (!rep.isDownloaded || rep.content === null) return null;
        if (rep.type === 'html') return <Page key={at} html={String(rep.content)} {...{ body, open, linkifyHtml, onLink }} />;
        return Array.isArray(rep.content) ? <Plain key={at} content={rep.content} {...{ linkify, onLink }} /> : null;
      })}
    </div>
  );
}

const NOTHING = { embeddedImagesDownloaded: false } as Body;
/** What an answer quotes, when that has a look of its own. */
const Quoted = ({ html }: { html: string }) => (html ? <Page html={html} body={NOTHING} open={false} linkifyHtml={() => {}} onLink={() => {}} /> : null);

// ---- Whose it is -----------------------------------------------------------------------------------------------------

function Top({ header, onPerson }: { header: Header; onPerson: (peep: Peep) => void }) {
  const groups: Array<[string, Peep[]]> = [
    ['From', [header.author]],
    ['To', header.to ?? []],
    ['Cc', header.cc ?? []],
    ['Bcc', header.bcc ?? []],
  ];
  return (
    <div className="mail-top">
      <h2>{subjectOf(header)}</h2>
      <time className="mail-date">{whenLong(header.date)}</time>
      {groups.map(
        ([label, peeps]) =>
          peeps.length > 0 && (
            <div key={label} className="mail-people" role="group" aria-label={label}>
              {label}
              {peeps.map((peep, at) => (
                <button key={at} type="button" className="mail-person" onClick={() => onPerson(peep)}>
                  <span>{nameOf(peep)}</span>
                </button>
              ))}
            </div>
          ),
      )}
    </div>
  );
}

// ---- Writing ---------------------------------------------------------------------------------------------------------

/** As high as what is written in it, so that the page scrolls and not the text in the page. */
function Text({ value, onType }: { value: string; onType: (value: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const { current } = area;
    current!.style.height = '0';
    current!.style.height = `${current!.scrollHeight}px`;
  }, [value]);
  return <textarea ref={area} className="mail-text" aria-label="Message" placeholder="Message" value={value} onChange={(event) => onType(event.target.value)} />;
}

export const mailPack = createPack('email', [
  adapt({ name: 'Mail.Quoted', component: Quoted, published: { html: '' }, props: (node) => ({ html: node.html }) }),
  adapt({ name: 'Mail.Top', component: Top, published: { header: null }, events: { onPerson: '' }, props: (node) => ({ header: node.header as unknown as Header, onPerson: (value: Peep) => node.doPerson({ value }) }) }),
  adapt({ name: 'Mail.Text', component: Text, published: { value: '' }, events: { onType: '' }, props: (node) => ({ value: node.value, onType: (value: string) => (node.setValue(value), node.doType({ value })) }) }),
  adapt({
    name: 'Mail.List',
    component: List,
    published: { lines: [], words: '', chosen: null, top: 0 },
    events: { onOpen: '', onHold: '', onSight: '' },
    props: (node) => ({
      lines: node.lines,
      words: node.words,
      chosen: node.chosen,
      top: node.top,
      onOpen: (value: Line) => node.doOpen({ value }),
      onHold: (value: Line) => node.doHold({ value }),
      onSight: (from: number, to: number) => node.doSight({ from, to }),
    }),
  }),
  adapt({
    name: 'Mail.Paper',
    component: Paper,
    published: { body: null, turn: 0, open: false, linkify: () => [], linkifyHtml: () => {} },
    events: { onLink: '' },
    props: (node) => ({ body: node.body, turn: node.turn, open: node.open, linkify: node.linkify, linkifyHtml: node.linkifyHtml, onLink: (value: Link) => node.doLink({ value }) }),
  }),
]);
