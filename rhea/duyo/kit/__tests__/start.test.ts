import { view, type Component } from '@duyojs/duyo';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { start } from '#kit/start.js';

let app: Component | undefined;
const bar = () => document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!;
const settle = () => act(() => new Promise<void>((done) => void setTimeout(done, 60)));

beforeEach(() => {
  document.head.innerHTML = '<meta name="theme-color" content="#c9d7de"><style>.rhea-app { background-color: rgb(1, 2, 3) } .rhea-app[data-dark] { background-color: rgb(4, 5, 6) }</style>';
  document.body.innerHTML = '<div id="root"></div>';
});
afterEach(() => void app?.destroy());

test('the status bar has the colour of the page once it is drawn, and follows it into the dark', async () => {
  view({ name: 'Test.Band', kind: 'rhea.App', appearance: 'light', components: [{ name: 'page', content: 'Hello' }] });
  await act(async () => void (app = start({ kind: 'Test.Band' })));
  await settle();
  expect(bar().content).toBe('#010203');
  act(() => void app!.set('appearance', 'dark'));
  await settle();
  expect(bar().content).toBe('#040506');

  // A page may keep a colour of its own.
  bar().dataset['own'] = 'yes';
  act(() => void app!.set('appearance', 'light'));
  await settle();
  expect(bar().content).toBe('#040506');
});
