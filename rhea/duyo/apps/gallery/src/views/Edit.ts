import { dataOf } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { changed, FILTER } from '../crop.js';
import { ALL, drawn, enhancement, PLAIN, type Effect, type Look, type Part } from '../edit.js';
import spec from './Edit.view.json';
import type { CodeBehind } from './Edit.view.gen.js';

const SHAPES: Array<[string, number]> = [
  ['Any', 0],
  ['Square', 1],
  ['3:4', 3 / 4],
  ['4:3', 4 / 3],
  ['16:9', 16 / 9],
];
const EFFECTS: Array<[string, Effect]> = [
  ['Normal', 'none'],
  ['B & W', 'bw'],
  ['Sepia', 'sepia'],
  ['Blue steel', 'bluesteel'],
  ['Faded', 'faded'],
];
const TOOLS = ['exposure', 'crop', 'effects'] as const;

/** Changes a copy of a photo: its light, its part, its colours. The photo itself stays. */
export default view(spec, {
  create() {
    this.inherited();
    this.look = { ...PLAIN } as Look;
    this.part = ALL as Part;
    this.shape = 0;
    this.$.cropTool.createComponents(SHAPES.map(([content, data]) => ({ kind: 'Kit.Button', content, data, ontap: 'shapeTapped' })), { owner: this });
    this.$.effectsTool.createComponents(EFFECTS.map(([content, data]) => ({ kind: 'Kit.Button', content, data, ontap: 'effectTapped' })), { owner: this });
    this.$.crop.set('src', this['file']);
    this.tool('exposure');
    this.draw();
  },
  tool(tool: (typeof TOOLS)[number]) {
    for (const one of TOOLS) {
      this.$[`${one}Tool`].setShowing(one === tool);
      this.$[`${one}Button`].setAttributes({ 'aria-pressed': String(one === tool) } as never);
    }
    this.$.crop.set('cropping', tool === 'crop');
  },
  draw() {
    const look = this.look as Look;
    const part = this.part as Part;
    this.$.crop.set('look', { ...look });
    this.$.enhance.setAttributes({ 'aria-pressed': String(!!look.enhance) } as never);
    const press = (bar: Component, now: unknown) => {
      for (const button of bar.children) button.setAttributes({ 'aria-pressed': String(dataOf(button) === now) } as never);
    };
    press(this.$.cropTool, this.shape);
    press(this.$.effectsTool, look.effect);
    this.$.save.setDisabled(!this.pixels || !!this.saving || !(changed(look) || part.width < 0.999 || part.height < 0.999));
  },
  pictureReady(_sender, { value }) {
    this.pixels = (value as { pixels: Uint8ClampedArray } | null)?.pixels;
    this.draw();
    return true;
  },
  exposureTapped() {
    this.tool('exposure');
    return true;
  },
  cropTapped() {
    this.tool('crop');
    return true;
  },
  effectsTapped() {
    this.tool('effects');
    return true;
  },
  enhanceTapped() {
    const look = this.look as Look;
    if (this.pixels) look.enhance = look.enhance ? null : enhancement(this.pixels as Uint8ClampedArray);
    this.draw();
    return true;
  },
  exposureMoved(_sender, { value }) {
    (this.look as Look).exposure = value as number;
    this.draw();
    return true;
  },
  effectTapped(sender: Component) {
    (this.look as Look).effect = dataOf<Effect>(sender);
    this.draw();
    return true;
  },
  shapeTapped(sender: Component) {
    this.shape = dataOf<number>(sender);
    this.$.crop.set('aspect', this.shape);
    this.draw();
    return true;
  },
  cropChanged(_sender, { value }) {
    this.part = value as Part;
    this.draw();
    return true;
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
  async saveTapped() {
    this.saving = true;
    this.draw();
    try {
      this.doSaved({ value: await drawn(this['file'] as File, { part: this.part as Part, filter: changed(this.look as Look) ? FILTER : '' }) });
    } catch (error) {
      console.warn(String(error));
      this.again();
    }
  },
  /** It was not saved: it can be tried once more. */
  again() {
    this.saving = false;
    this.draw();
  },
} satisfies CodeBehind & Record<string, unknown>);
