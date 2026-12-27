# Anser

A revival of Firefox OS: Gaia 2.6, the last and best-looking version, on a
modern Gecko. **Anser** is the system, **Rhea** is its interface.

It runs in a phone-sized window on Linux, and on one phone, the Sony Xperia XA2,
as a system of its own next to LuneOS ([docs/dual-boot.md](docs/dual-boot.md)).
This is development work, not something for every day.

## Run it

    ./run.sh            # 390x844 window
    ./run.sh 412x915    # another size

`run.sh` starts the app server (`run-daemon.sh`) if it is not running yet, then
the engine. All data is kept in `run/profile`.

## Parts

| Folder | What it is | Licence |
| --- | --- | --- |
| `rhea/` | The interface: Gaia 2.6 with a compatibility layer and a new look | Apache-2.0 |
| `rhea/compat/` | Stand-ins for Firefox OS interfaces that Gecko dropped | Apache-2.0 |
| `rhea/skin/` | The new look: one base sheet, one sheet per app, icons, wallpaper, the Fira Sans font | Apache-2.0, font OFL-1.1 |
| `engine/patches/` | Anser's changes to the engine, on top of `01c461731c` | MPL-2.0 |
| `service/patches/` | Anser's changes to the background service, on top of `258e11daf` | as api-daemon |
| `phone/` | Building for the phone, Anser's own system for it, and tests | Apache-2.0 |
| `src/gecko-b2g/` | The engine: capyloon/gecko-b2g, Gecko 123 (not in this repository) | MPL-2.0 |
| `src/api-daemon/` | Device services and app server, in Rust (not in this repository) | see there |
| `src/nutria/` | Capyloon's interface. For reading only: AGPL-3.0, no code is taken from it | AGPL-3.0 |

## Build it

    ./build-engine.sh        # the engine; log in logs/build.log
    rhea/build.sh            # every app into run/profile
    rhea/build.sh clock      # one app
    node rhea/build/pack.mjs # enough after a change to rhea/compat or rhea/skin

## Develop

`./dev.sh` restarts Anser with remote control on; `./dev.sh stop` ends it.
`rhea/tools/anser.mjs` then drives it: `shot`, `tap`, `swipe`, `js` (in the
system app) and `app <name>` (inside an app), joined with `--`. `logfilter.sh`
shows the log without the usual noise.

What works and what does not is in [docs/status.md](docs/status.md), the longer
road in [docs/plan.md](docs/plan.md).

## Credits

Gaia and Gecko are the work of Mozilla and of many volunteers; gecko-b2g and
api-daemon are kept alive by the Capyloon project. Anser is not affiliated with
or endorsed by either.
