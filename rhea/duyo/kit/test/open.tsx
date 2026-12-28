import { createRuntime, defaultKindRegistry, type Component, type ComponentDefinition } from '@duyojs/duyo';
import { basePack, createRenderer, installPack, RuntimeView, type KindPack } from '@duyojs/duyo/react';
import { rheaPack } from '@duyojs/duyo/rhea';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect } from 'vitest';

const runtimes: Array<ReturnType<typeof createRuntime>> = [];
// What Duyo warns of is a mistake in a view, which no test should overlook.
afterEach(() => {
  const warned = [...new Set(runtimes.splice(0).flatMap(({ diagnostics }) => diagnostics.map(({ code, path, message }) => `${code} ${path ?? ''}: ${message.slice(0, 160)}`)))];
  expect(warned).toEqual([]);
});

const installed = new Set<KindPack>();

/** Draws an app, or one of its views, as `start()` does. */
export function open(root: ComponentDefinition, ...packs: KindPack[]) {
  const all = [basePack, rheaPack, ...packs];
  for (const pack of all) {
    if (!installed.has(pack)) installPack(defaultKindRegistry, pack);
    installed.add(pack);
  }
  const runtime = createRuntime();
  runtimes.push(runtime);
  let app!: Component;
  act(() => void (app = runtime.create(root)));
  const result = render(<RuntimeView root={app} renderer={createRenderer(all)} />);
  return { ...result, runtime, app };
}

/** Lets promises that are ready run, and what they change be drawn. */
export const settle = (ms = 0) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

export const tap = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
export const text = (selector: string) => document.querySelector(selector)?.textContent ?? null;
export const texts = (selector: string) => [...document.querySelectorAll(selector)].map((element) => element.textContent);
