# Anser

A revival of Firefox OS: Gaia 2.6, the last and best-looking version, on a
modern Gecko. **Anser** is the system, **Rhea** is its interface. Its apps are written anew with Duyo,
in Rhea's own design system: [docs/duyo.md](docs/duyo.md).

![The lock screen, Home, the tray, Calendar and Settings](docs/progress/2026-12-29-anser.png)

It runs in a phone-sized window on Linux, and on one phone, the Sony Xperia XA2,
as a system of its own next to LuneOS ([docs/dual-boot.md](docs/dual-boot.md)).
This is development work, not something for every day. Data is not encrypted, updates do not come
by themselves, and there are no warnings about dangerous websites: [what is safe and what is not](docs/status.md#safety).

## Get it

The scripts expect it in `~/anser` (a link is enough).

    git clone https://github.com/achunt2143/anser ~/anser
    cd ~/anser
    ./get-sources.sh         # engine and service, with Anser's patches on top, and Rhea's look
    (cd rhea/build && npm ci)

Then build it (below). So far this has been done on one computer only, with Ubuntu;
expect to fit `mozconfig-esr153` to yours. The engine wants about 35 GB of disk space.

## Run it

    ./run.sh            # 390x844 window
    ./run.sh 412x915    # another size

`run.sh` starts the app server (`run-daemon.sh`) if it is not running yet, then
the engine, Firefox ESR 153. All data is kept in `run/profile-esr153`; `run/profile`
has the built apps.

Until 29 December 2026 it started an older engine, Gecko 123, which kept its data in
`run/profile`. That data is not used any more, but it is still there: nothing deletes it.

## Parts

| Folder | What it is | Licence |
| --- | --- | --- |
| `rhea/` | The interface: Gaia 2.6 with a compatibility layer and a new look | Apache-2.0 |
| `rhea/duyo/` | Rhea's apps, written anew with Duyo: [docs/duyo.md](docs/duyo.md) | Apache-2.0 |
| `rhea/compat/` | Stand-ins for Firefox OS interfaces that Gecko dropped | Apache-2.0 |
| `rhea/skin/` | The new look: one base sheet, one sheet per app, icons, wallpaper, the Fira Sans font | Apache-2.0, font OFL-1.1 |
| `engine-esr153/patches/` | The engine: a small application of Anser's own on Firefox 153.9.0esr | MPL-2.0 |
| `service/patches/` | Anser's changes to the background service, on top of `258e11daf` | Apache-2.0 |
| `phone/` | Building for the phone, Anser's own system for it, and tests | Apache-2.0 |
| `src/gecko-esr153/` | Firefox ESR 153 with these changes (not in this repository) | MPL-2.0 |
| `src/api-daemon/` | Device services and app server, in Rust (not in this repository) | Apache-2.0 |
| `src/duyo-packs/` | Rhea's look, which the apps are drawn with (not in this repository) | Apache-2.0 |

## Build it

    (cd src/api-daemon && cargo build --release)   # app server
    ./build-esr153.sh        # the engine; log in logs/build-esr153.log
    rhea/build.sh            # every app into run/profile
    rhea/build.sh clock      # one app
    node rhea/build/pack.mjs # enough after a change to rhea/compat or rhea/skin

## Develop

`./dev.sh` restarts Anser with remote control on; `./dev.sh stop` ends it.
`rhea/tools/anser.mjs` then drives it: `shot`, `tap`, `swipe`, `js` (in the
system app) and `app <name>` (inside an app), joined with `--`. `logfilter.sh`
shows the log without the usual noise.

The engine needs what `mozconfig-esr153` names: Mozilla's clang 19, system roots, nasm and sccache in
`~/.mozbuild`, a current Rust from rustup, cbindgen 0.29.4 in `~/.mozbuild/cbindgen-esr153`, and
Python 3.12 from pyenv (`env-esr153.sh`). Its script waits until there is enough memory, since the
last step takes much.

What works and what does not is in [docs/status.md](docs/status.md), what is left
for 1.0 in [docs/1.0.md](docs/1.0.md), the longer road in [docs/plan.md](docs/plan.md).

## Credits

Gaia and Gecko are the work of Mozilla and of many volunteers; gecko-b2g was kept
going by KaiOS Technologies and the Capyloon project, which also wrote api-daemon.
Anser is not affiliated with or endorsed by any of them. Licences: [NOTICE](NOTICE).
