import { view, type Component } from '@duyojs/duyo';

import type { Folder, Header, Matched, Messages, Search } from '../engine.js';
import { api, follow } from '../mail.js';
import { isFresh, subjectOf, whoIn } from '../model.js';
import type { Line } from '../parts.js';
import spec from './Search.view.json';
import type { CodeBehind } from './Search.view.gen.js';

const WHERE: Search[] = [
  { author: true, recipients: true, subject: true, body: true },
  { author: true, recipients: false, subject: false, body: false },
  { author: false, recipients: true, subject: false, body: false },
  { author: false, recipients: false, subject: true, body: false },
  { author: false, recipients: false, subject: false, body: true },
];

/** Looks through what is on the phone of one folder. */
export default view(spec, {
  create() {
    this.inherited();
    this.$.head.setContent(`Search ${(this.folder as Folder).name}`);
    this.slice = null as Messages<Matched> | null;
    setTimeout(() => !this.destroyed && document.querySelector<HTMLInputElement>('.rhea-panel[data-open] input[type=search]')?.focus(), 300);
    this.draw();
  },
  destroy() {
    clearTimeout(this.soon);
    (this.slice as Messages<Matched> | null)?.die();
    return this.inherited();
  },
  typed() {
    clearTimeout(this.soon);
    this.soon = setTimeout(() => !this.destroyed && this.look(), 250);
    return true;
  },
  whereChosen() {
    this.look();
    return true;
  },
  look() {
    const words = this.$.words.value.trim();
    (this.slice as Messages<Matched> | null)?.die();
    const slice = words ? api.searchFolderMessages(this.folder as Folder, words, WHERE[this.$.where.selected as number]!) : null;
    this.slice = slice;
    this.$.list.setTop(this.$.list.top + 1);
    if (slice) follow(slice, () => slice === this.slice && this.draw());
    this.draw();
  },
  lines(): Line[] {
    const folder = this.folder as Folder;
    return ((this.slice as Messages<Matched> | null)?.items ?? []).map(({ header, matches }) => {
      const [found] = (matches['body'] as Array<{ text: string }> | null) ?? [];
      return { id: header.id, header, who: whoIn(header, folder), subject: subjectOf(header), snippet: found?.text ?? header.snippet ?? '', fresh: isFresh(header, folder) };
    });
  },
  draw() {
    if (this.destroyed) return;
    const slice = this.slice as Messages<Matched> | null;
    const lines = this.lines();
    const busy = slice && (slice.status === 'new' || slice.status === 'synchronizing');
    this.$.list.setWords(this.$.words.value.trim());
    this.$.list.setLines(lines);
    this.$.page.setShowing(lines.length > 0);
    this.$.empty.setShowing(!lines.length);
    this.$.empty.setContent(!slice ? '' : busy ? 'Looking…' : 'Nothing found');
    this.$.empty.setDetail(slice && !busy ? 'Only mail that is on this phone was looked through.' : '');
  },
  inSight(_sender: Component, event: Record<string, unknown>) {
    const slice = this.slice as Messages<Matched> | null;
    if (slice && (event['to'] as number) >= slice.items.length && !slice.atBottom && !slice.pendingRequestCount) slice.requestGrowth(1, false);
    return true;
  },
  lineTapped(_sender: Component, event: Record<string, unknown>) {
    const beside = (id: string, by: number): Header | null => {
      const items = (this.slice as Messages<Matched> | null)?.items ?? [];
      const at = items.findIndex(({ header }) => header.id === id);
      return at < 0 ? null : (items[at + by]?.header ?? null);
    };
    this.doOpen({ header: (event['value'] as Line).header, beside });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
