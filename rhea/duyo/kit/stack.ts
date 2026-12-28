import { kind, type Component, type ComponentDefinition } from '@duyojs/duyo';

/** As long as a panel needs to leave (`--rh-time`). */
const LEAVE_MS = 300;

const contains = (page: Component, part: Component | undefined): boolean => !!part && (part.parent === page || contains(page, part.parent));

/**
 * Pages over pages: `push()` slides one in and makes it only then, `pop()` slides the last one out and forgets it. A page
 * that raises `onClosed` goes by itself.
 */
kind({
  name: 'Kit.Stack',
  kind: 'duyo.Control',
  classes: 'kit-stack',
  handlers: { onClosed: 'pageClosed' },
  create() {
    this.inherited();
    this['pages'] = [];
  },
  /** Without `slide` it is there at once: the first page an app opens with. */
  push(definition: ComponentDefinition, owner: Component, slide = true): Component {
    const panel = this.createComponent({ kind: 'rhea.Panel', open: !slide }, { owner: this });
    const page = panel.createComponent({ fit: true, ...definition }, { owner });
    (this['pages'] as Component[]).push(panel);
    // Drawn outside first, so that it slides.
    if (slide) requestAnimationFrame(() => requestAnimationFrame(() => !panel.destroyed && panel.set('open', true)));
    return page;
  },
  pageClosed(sender: Component): boolean {
    this['pop']((this['pages'] as Component[]).map((panel) => panel.children[0]!).find((page) => page === sender || contains(page, sender)));
    return true;
  },
  /** Takes away the last page, or everything above `page`, and that one, too. */
  pop(page?: Component): void {
    const pages = this['pages'] as Component[];
    const from = page ? pages.findIndex((panel) => panel.children[0] === page) : pages.length - 1;
    if (from < 0) return;
    for (const panel of pages.splice(from)) {
      panel.set('open', false);
      setTimeout(() => !panel.destroyed && panel.destroy(), LEAVE_MS);
    }
  },
  clear(): void {
    const [first] = this['pages'] as Component[];
    if (first) this['pop'](first.children[0]);
  },
});

/** What a `Kit.Stack` in a view can do; its generated type does not know. */
export interface Stack extends Component {
  pages: Component[];
  push(definition: ComponentDefinition, owner: Component, slide?: boolean): Component;
  pop(page?: Component): void;
  clear(): void;
}
