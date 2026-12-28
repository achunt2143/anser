# Rhea's apps in Duyo

Each folder in `apps/` is one app. Why they are here: [docs/duyo.md](../../docs/duyo.md).

    node build.mjs clock        # one app into out/clock
    node build.mjs              # all of them
    APP=clock npx vite          # in a browser at 127.0.0.1:5194, with a pretend phone
    npm test                    # all tests
    npm run typecheck           # views and types
    npx duyo-views apps kit     # after a change to a *.view.json
    node build.mjs --duyo       # after a change to Duyo or to the pack

`node ../build/pack.mjs` then puts them into Anser's profile. On the phone:
`phone/dev.sh clock`.

## An app

| File | What it is |
| --- | --- |
| `manifest.webapp` | as on Firefox OS: name, icon, permissions, the requests it answers |
| `index.html` and others | its windows; most apps have one |
| `src/views/X.view.json` | what a page consists of, made of `rhea.*` parts |
| `src/views/X.ts` | what it does |
| `src/views/X.view.gen.ts` | written by `duyo-views`, not by hand |
| `src/pretend.ts` | a phone for the browser and the tests, without a phone |
| `public/` | files it brings along; `gaia.json` lists more from `rhea/shared` |
| `vite.plugin.mjs` | only where an app needs more from the build: E-Mail's bundles its engine |

A page's own rules are few. Where a rule would help other apps, it belongs in the pack
(`packages/rhea` in Duyo).

## The kit

What the apps share, imported from `#kit`:

- **the phone:** `settings`, `activity` and `onActivity` (one app asks another),
  `storage`, `answer` (turns the old requests into promises), contacts, calls;
- **`Kit.Stack`:** pages that slide over each other. A page goes when it raises
  `onClosed`;
- **`Kit.Item`, `Kit.Button`, `Kit.Switch`** and others: Rhea's parts that carry `data`,
  read with `dataOf(sender)`;
- **`Kit.Toggle`, `Kit.Choice`:** a switch and a list that show one of the phone's
  settings and follow it;
- **`Kit.Back`:** a header whose arrow closes the page;
- **`Kit.To`** (`#kit/to.js`, with `toPack` for `start()`): to whom a message goes, as chips;
- **`notice()`, `takeNotices()`** (`#kit/notes.js`): notices in the tray, and taking them back;
- **`kept`** (`#kit/db.js`): small things to remember from one start to the next;
- **`.kit-drawer`:** a panel that comes from the side, as in Calendar and E-Mail.

The interfaces of the phone (`navigator.mozSettings`, `mozTelephony` and so on) still come
from `rhea/compat`, which is loaded before every app.

## Pictures, videos and songs

What Camera, Gallery, Music and Video share, from `#kit/media/index.js`; give `mediaPack` to
`start()`:

- **`library()`:** all files of a kind with what is known of them, kept from one time to the
  next. It looks for new ones by itself;
- **`Kit.Shelf`:** thousands of them in a list or a grid, of which only the visible are drawn;
- **`Kit.Frames`:** one picture over the whole screen, swiped and enlarged with two fingers;
- **`Kit.Film`, `Kit.Player`:** a video with its controls, alone or as a page;
- **`Kit.Facts`:** what is known of a file, line by line;
- **`drawn()`:** a picture cut, coloured or made smaller, with what the camera wrote in it;
- **`tagsOf()`:** title, artist, album and cover of a song;
- **`remote()`:** the player in the tray and the buttons of a headset;
- **`save()`, `share()`:** to the phone, or to another app.

## E-Mail

Its engine is Gaia's, in `rhea/apps/email/js/ext`: `src/engine.ts` says what of it is used.
It runs in a worker and asks the page for sockets, files and alarms. For trying it, a server
for IMAP, POP3 and SMTP that forgets everything when it ends:

    python3 apps/email/tests/mail_server.py --help

## Worth knowing

- The engine is Firefox ESR 153, on the phone and on a computer. Chrome is good for a quick
  look at a page; what counts is how it runs in Anser.
- `npm run typecheck` and `build.mjs` must not run at the same time.
- `Notification.get()` answers nothing, so `#kit/notes.js` keeps its own list of an app's notices.
- On the phone, `window.open` lets other events run before it returns. A window that
  must open once needs a guard.
- A changed manifest counts only after a restart: the system keeps a copy.
- The tests fail on any warning from Duyo, such as a property a part does not have.
