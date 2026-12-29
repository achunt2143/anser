# Developing Rhea apps

Each folder under [apps](apps) is a Duyo package. See the [app overview](../../docs/duyo.md) for the migration from Gaia and the [build instructions](../../README.md#try-it-on-linux) for the initial setup.

## Build and preview

Run these commands from `rhea/duyo/` after fetching the Rhea component pack.

```sh
node build.mjs clock       # build Clock into out/clock
node ../build/pack.mjs     # package the output for Anser
APP=clock npx vite         # preview with simulated device APIs
```

Vite defaults to `http://127.0.0.1:5194`. The preview is useful for layout and interaction tests. Check device integration in Anser itself. From the repository root, `phone/dev.sh clock` deploys to an existing development phone.

```sh
node build.mjs             # build all Duyo apps
node build.mjs --pack      # refresh the local component pack
npm run views              # regenerate view bindings
npm run typecheck          # check bindings, TypeScript and Rhea conventions
npm test                   # run Vitest
```

Run the build and type checks sequentially. Both use the local component pack. The test suite treats Duyo warnings as failures.

## App structure

| File | Purpose |
| --- | --- |
| `manifest.webapp` | Name, icons, permissions and supported activities |
| `index.html` | Main window entry point. Apps with multiple windows can have additional HTML files. |
| `src/views/X.view.json` | View structure and component properties |
| `src/views/X.ts` | Behaviour and event handlers |
| `src/views/X.view.gen.ts` | Generated bindings. Edit the view definition and rerun `npm run views`. |
| `src/pretend.ts` | Simulated phone services for previews and tests |
| `public/` | Static assets. A `gaia.json` file can also identify assets from `rhea/shared`. |
| `vite.plugin.mjs` | Optional build steps such as bundling the mail engine |

Keep app-specific styling with the view. Shared components and styles belong in `packages/rhea` in [duyo-packs](https://github.com/achunt2143/duyo-packs).

## Shared APIs

The compatibility layer in `rhea/compat/` loads before the apps and provides interfaces such as `navigator.mozSettings`. Import shared helpers from `#kit`.

- `settings` and `storage` wrap device APIs. `answer` converts legacy requests into promises.
- `activity` and `onActivity` let apps request and handle actions across package boundaries.
- `rhea.Stack` manages navigation. A page emits `onClosed` when it closes. `Kit.Back` adds a back button to the header.
- `Kit.Item`, `Kit.Button` and `Kit.Switch` carry data that handlers read with `dataOf(sender)`.
- `Kit.Toggle` and `Kit.Choice` follow a system setting and update it when the user makes a selection.
- `#kit/notes.js` provides `notice()` and `takeNotices()`. It tracks notifications locally because `Notification.get()` returns no entries in Anser.
- `kept` in `#kit/db.js` persists small values across launches.

## Media

Pass `mediaPack` from `#kit/media/index.js` to `start()`. Camera, Gallery, Music and Video share the following tools.

| API | Purpose |
| --- | --- |
| `library()` | Index files, cache metadata and detect new media |
| `rhea.Shelf`, `rhea.Pager` | Virtualised lists and grids, fullscreen photos, swiping and zoom |
| `rhea.Player`, `Kit.Player`, `Kit.Facts` | Video playback, controls and file details |
| `drawn()` in `drawn.ts` | Crop, filter or resize a picture |
| `tagsOf()` in `tags.ts` | Read track, artist, album and cover metadata |
| `remote()` in `remote.ts` | Connect the tray player and headset controls |
| `save()`, `share()` | Save media or send it to another app |

## Email testing

E-Mail uses Gaia's worker from `rhea/apps/email/js/ext`. The adapter in `apps/email/src/engine.ts` connects the worker to sockets, storage and alarms. For a temporary IMAP, POP3 and SMTP server, run `python3 apps/email/tests/mail_server.py --help`.

## Runtime behaviour

Restart Anser after changing a manifest so the shell reloads its cached copy. On the phone, `window.open` can process other events before it returns. Guard against duplicate opens when a window must be unique.
