import { dayText } from '#kit';
import { followNames, refreshNames } from '#kit/names.js';
import { view, type Component } from '@duyojs/duyo';

import { allGroups, deleteGroups, missed, type Group } from '../log.js';
import type { Row } from './Row.js';
import './Row.js';
import spec from './Log.view.json';
import type { CodeBehind } from './Log.view.gen.js';

const idOf = ({ id }: Group): string => id.join(' ');

/** All calls that were made, came and were missed, under their days. */
export default view(spec, {
  create() {
    this.inherited();
    this.groups = [] as Group[];
    this.marked = null as Set<string> | null;
    this.onDestroy(followNames(() => !this.destroyed && this.show()));
    void refreshNames().then(() => this.refresh());
  },
  async refresh() {
    const groups = await allGroups().catch(() => []);
    if (this.destroyed) return;
    this.groups = groups;
    this.show();
  },
  shown(): Group[] {
    return (this.groups as Group[]).filter((group) => !this.$.which.selected || missed(group));
  },
  show() {
    const marked = this.marked as Set<string> | null;
    const rows: Row[] = [];
    let day = 0;
    for (const group of this.shown()) {
      if (group.id[0] !== day) rows.push({ id: `: ${(day = group.id[0])}`, heading: dayText(new Date(day)) });
      rows.push({ id: idOf(group), group, marked: marked ? marked.has(idOf(group)) : undefined });
    }
    this.$.rows.setItems(rows);
    this.$.page.setShowing(rows.length > 0);
    this.$.empty.setShowing(!rows.length);
    this.$.empty.setContent(this.$.which.selected ? 'No missed calls' : 'No calls recorded');
    this.$.choose.setShowing(!marked && rows.length > 0);
    this.$.header.setAction(marked ? 'close' : '');
    this.$.header.setContent(marked ? (marked.size ? `${marked.size} selected` : 'Select calls') : 'Call log');
    this.$.delete.setShowing(!!marked?.size);
    this.$.all.setShowing(!!marked);
    return true;
  },
  /** Shows one of the two lists: 0 all, 1 the missed ones. */
  open(which: number) {
    this.marked = null;
    this.$.which.setSelected(which);
    this.show();
  },

  // ---- One of them
  picked(_sender: Component, event: Record<string, unknown>) {
    const group = (event['value'] as Row).group!;
    const marked = this.marked as Set<string> | null;
    if (!marked) {
      if (group.number) this.doCall({ value: group.number });
      else this.doInfo({ value: group });
      return true;
    }
    if (!marked.delete(idOf(group))) marked.add(idOf(group));
    this.show();
    return true;
  },
  infoTapped(_sender: Component, event: Record<string, unknown>) {
    this.doInfo({ value: (event['value'] as Row).group });
    return true;
  },
  keysTapped() {
    this.doKeys({});
    return true;
  },

  // ---- Several of them
  mark(marked: Set<string> | null) {
    this.marked = marked;
    this.show();
    return true;
  },
  held(_sender: Component, event: Record<string, unknown>) {
    return this.mark(new Set([idOf((event['value'] as Row).group!)]));
  },
  chooseTapped() {
    return this.mark(new Set());
  },
  chooseEnded() {
    return this.mark(null);
  },
  noneTapped() {
    return this.mark(new Set());
  },
  everyTapped() {
    return this.mark(new Set(this.shown().map(idOf)));
  },
  deleteTapped() {
    const { size } = this.marked as Set<string>;
    this.$.ask.setContent(size === 1 ? 'Delete selected log?' : `Delete ${size} logs?`);
    this.$.ask.setOpen(true);
    return true;
  },
  async deleteConfirmed() {
    this.$.ask.setOpen(false);
    const marked = this.marked as Set<string>;
    await deleteGroups((this.groups as Group[]).filter((group) => marked.has(idOf(group))));
    this.marked = null;
    await this.refresh();
  },
} satisfies CodeBehind & Record<string, unknown>);
