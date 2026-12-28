import type { Part } from '#kit/media/drawn.js';

export * from '#kit/media/drawn.js';

/** What is done to its colours. */
export interface Look {
  /** From -3, dark, to 3, bright. */
  exposure: number;
  effect: Effect;
  /** What makes the most of its light and colours: how much stronger each colour gets, and from where. */
  enhance: Array<{ slope: number; intercept: number }> | null;
}
export const PLAIN: Look = { exposure: 0, effect: 'none', enhance: null };

/** Gaia's effects: how much red, green and blue goes into each, and a little more of it. */
export const EFFECTS = {
  none: null,
  bw: [0.65, 0.25, 0.1, 0, 0.65, 0.25, 0.1, 0, 0.65, 0.25, 0.1, 0],
  sepia: [0.393, 0.769, 0.189, 0, 0.349, 0.686, 0.168, 0, 0.272, 0.534, 0.131, 0],
  bluesteel: [1, 0.25, 0.65, 0, 0.1, 1, 0.65, 0, 0.1, 0.25, 1, 0.1],
  faded: [1, 0.2, 0.2, 0.03, 0.2, 0.7, 0.2, 0.05, 0.1, 0, 0.8, 0],
} as const;
export type Effect = keyof typeof EFFECTS;

/** As an SVG matrix, which has a column for what can be seen through. */
export const matrix = (effect: Effect): string | null => {
  const values = EFFECTS[effect];
  return values && [0, 4, 8].map((row) => `${values.slice(row, row + 3).join(' ')} 0 ${values[row + 3]}`).join(' ') + ' 0 0 0 1 0';
};

/** Finds the darkest and the brightest of each colour, but for a few pixels, and makes them black and white. */
export function enhancement(pixels: Uint8ClampedArray): Look['enhance'] {
  const count = pixels.length / 4;
  return [0, 1, 2].map((colour) => {
    const amounts = new Array<number>(256).fill(0);
    for (let at = colour; at < pixels.length; at += 4) amounts[pixels[at]!]!++;
    const bound = (values: number[]) => {
      let left = count * 0.01;
      return values.findIndex((amount) => (left -= amount) < 0);
    };
    const low = Math.max(0, bound(amounts)) / 255;
    const high = 1 - Math.max(0, bound([...amounts].reverse())) / 255;
    // A picture of one colour stays as it is, and no other gets more than twice as strong.
    const slope = high - low < 0.05 ? 1 : Math.min(2, 1 / (high - low));
    return { slope, intercept: slope === 1 ? 0 : -low * slope };
  });
}

/** A corner is dragged, or the whole part (`move`). `by` and the smallest size are parts of the picture, too; `shape` is width by height in them. */
export function dragged(part: Part, what: 'move' | 'nw' | 'ne' | 'sw' | 'se', by: { x: number; y: number }, shape: number, least: { width: number; height: number }): Part {
  const within = (low: number, value: number, high: number) => Math.min(high, Math.max(low, value));
  if (what === 'move') return { ...part, x: within(0, part.x + by.x, 1 - part.width), y: within(0, part.y + by.y, 1 - part.height) };
  const [left, top] = [what[1] === 'w', what[0] === 'n'];
  // The corner on the other side stays.
  const [right, bottom] = [part.x + part.width, part.y + part.height];
  const most = { width: left ? right : 1 - part.x, height: top ? bottom : 1 - part.y };
  let width = within(least.width, part.width + (left ? -by.x : by.x), most.width);
  let height = within(least.height, part.height + (top ? -by.y : by.y), most.height);
  if (shape) {
    width = Math.min(width, most.width, most.height * shape);
    height = width / shape;
  }
  return { x: left ? right - width : part.x, y: top ? bottom - height : part.y, width, height };
}

/** More pixels than this are more than the phone has room for while it works. */
