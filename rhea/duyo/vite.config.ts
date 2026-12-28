import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { duyoViews } from '@duyojs/duyo/views/vite';
import { defineConfig, type Plugin } from 'vite';

/** One app at a time: `APP=clock npx vite` shows it in a browser, `node build.mjs clock` builds it. */
const here = import.meta.dirname;
const app = process.env['APP'] ?? 'clock';
const root = join(here, 'apps', app);

/** Its pages. An app of several parts, such as Contacts and Phone, has them in folders. */
const pages = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.html')).map((name) => join(root, name));

/** What the app takes over from Gaia as it is: its manifest, and the files of rhea/shared that `gaia.json` lists. */
function gaiaFiles(): Plugin {
  const shared = resolve(here, '../shared');
  const list: string[] = existsSync(join(root, 'gaia.json')) ? JSON.parse(readFileSync(join(root, 'gaia.json'), 'utf8')) : [];
  let out = '';
  return {
    name: 'gaia-files',
    configResolved: (config) => void (out = config.build.outDir),
    writeBundle() {
      cpSync(join(root, 'manifest.webapp'), join(out, 'manifest.webapp'));
      for (const path of list) cpSync(join(shared, path), join(out, 'shared', path), { recursive: true });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = decodeURIComponent((request.url ?? '').split('?')[0]!);
        const wanted = list.find((entry) => path.startsWith(`/shared/${entry}`));
        if (!wanted || path.includes('..') || !existsSync(join(shared, path.slice(8)))) return next();
        response.end(readFileSync(join(shared, path.slice(8))));
      });
    },
  };
}

/** What only this app's build does. */
const own = join(root, 'vite.plugin.mjs');
const ownPlugins: Plugin[] = existsSync(own) ? [((await import(own)) as { default(): Plugin }).default()] : [];

export default defineConfig({
  root,
  base: '/',
  esbuild: { jsx: 'automatic' },
  plugins: [duyoViews({ dir: root }), gaiaFiles(), ...ownPlugins],
  resolve: { alias: { '#kit': join(here, 'kit') }, dedupe: ['react', 'react-dom'] },
  build: {
    // The phone's engine is Gecko 123.
    target: 'firefox123',
    outDir: join(here, 'out', app),
    emptyOutDir: true,
    // Packed as it is; the apps are read from the device, so nothing is won by many small files.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    rollupOptions: { input: pages },
  },
  cacheDir: join(here, 'node_modules/.vite', app),
  optimizeDeps: { include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'], exclude: ['@duyojs/duyo', '@duyojs/rhea'] },
  // Rhea's own pictures and Gaia's lists are next to this folder.
  server: { port: 5194, host: '127.0.0.1', fs: { allow: [resolve(here, '..')] } },
});
