import { kind, type Component } from '@duyojs/duyo';

import { settings } from './phone.js';

/** A switch that is one of the phone's settings: it shows it, follows it and changes it. */
kind({
  name: 'Kit.Toggle',
  kind: 'rhea.Switch',
  published: { setting: '', byDefault: false },
  handlers: { onChange: 'switched' },
  create() {
    this.inherited();
    this.onDestroy(settings.watch(this['setting'] as string, this['byDefault'] as boolean, (on) => this.set('value', !!on)));
  },
  switched(): void {
    void settings.set({ [this['setting'] as string]: this['value'] });
  },
});

/** The same for a choice. Some settings were kept as text by older versions, so `"60"` is 60, too. */
kind({
  name: 'Kit.Choice',
  kind: 'rhea.Select',
  published: { setting: '', byDefault: null },
  handlers: { onChange: 'chosen' },
  create() {
    this.inherited();
    this.onDestroy(settings.watch<unknown>(this['setting'] as string, this['byDefault'], (now) => this['show'](now)));
  },
  show(now: unknown): void {
    const same = (this['options'] as Array<{ value: unknown }>).find(({ value }) => String(value) === String(now));
    this.set('value', same ? same.value : null);
  },
  chosen(): void {
    void settings.set({ [this['setting'] as string]: this['value'] });
  },
});

/** The header of a page on a `rhea.Stack`. Its arrow closes the page, which needs no code of its own for that. */
kind({
  name: 'Kit.Back',
  kind: 'rhea.Header',
  events: { onClosed: '' },
  handlers: { onAction: 'back' },
  create() {
    this.inherited();
    this.set('action', 'back');
  },
  back(): boolean {
    (this as Component & { doClosed(event: object): void }).doClosed({});
    return true;
  },
});
