import '@duyojs/rhea/css';
import './kit.css';

import { createRuntime, defaultKindRegistry, type Component, type ComponentDefinition } from '@duyojs/duyo';
import { basePack, createRenderer, installPack, renderInto, type KindPack } from '@duyojs/duyo/react';
import { rheaPack } from '@duyojs/rhea';

// Anser has Fira Sans installed; an ordinary browser needs the pack's own copy.
if (import.meta.env.DEV) void import('@duyojs/rhea/fonts');

/** The status bar takes the colour of the band under it, which is another one in the dark. */
function tintStatusBar(): void {
  requestAnimationFrame(() => {
    // A window that is a question only is as dark as the question, whatever is under it.
    const parts = [...(document.querySelector('.rhea-app')?.children ?? [])].filter((part) => getComputedStyle(part).display !== 'none');
    if (parts.every((part) => part.classList.contains('rhea-layer'))) return;
    const headers = [...document.querySelectorAll('.rhea-app .rhea-header')].filter((header) => !header.closest('.rhea-panel') && header.clientHeight > 0 && header.getBoundingClientRect().top <= 0);
    const top = headers[0] ?? document.querySelector('.rhea-app');
    const colour = top && getComputedStyle(top).backgroundColor.match(/\d+/g);
    const meta = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
    if (!colour || colour.length !== 3 || !meta || meta.dataset['own']) return; // see-through: the page's own colour is right
    const hex = `#${colour.map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
    if (meta.content !== hex) meta.content = hex;
  });
}

/** Looks again when the app is first drawn, which takes React a moment, when it turns dark or light, and when one of its parts comes or goes. */
function followBand(place: HTMLElement): void {
  const changes = new MutationObserver(look);
  function look(): void {
    const app = place.querySelector('.rhea-app');
    changes.observe(place, { childList: true });
    if (app) changes.observe(app, { childList: true, attributes: true, attributeFilter: ['data-dark'] });
    for (const part of app?.children ?? []) changes.observe(part, { attributes: true, attributeFilter: ['style'] });
    tintStatusBar();
  }
  look();
}

/** Draws the app into the page. `packs` are the parts an app draws itself. */
export function start(root: ComponentDefinition, ...packs: KindPack[]): Component {
  const all = [basePack, rheaPack, ...packs];
  for (const pack of all) installPack(defaultKindRegistry, pack);
  const runtime = createRuntime({ onDiagnostic: (d) => console.warn(`[duyo] ${d.code} ${d.path ?? ''}: ${d.message}`, d.hint ?? '') });
  const app = runtime.create(root);
  const place = document.getElementById('root')!;
  renderInto(app, createRenderer(all), place);
  followBand(place);
  // For the tests that drive the running app (rhea/tools/anser.mjs).
  Object.assign(window, { duyo: { runtime, app } });
  import.meta.hot?.on('vite:beforeUpdate', () => location.reload());
  return app;
}
