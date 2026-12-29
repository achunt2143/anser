# Anser

**Firefox OS, back on an engine of today.**

![The lock screen, Home, the tray, Calendar and Settings](docs/pictures/anser.png)

Firefox OS was a phone system made of the web. Mozilla gave it up in 2016, and the open engine that others carried on from
it has stood still since 2024. Anser takes its last and best-looking version, puts it on Firefox ESR 153, and
draws it anew: round icons, thin italic titles, one bold colour for each family of apps.

It runs on two things today: in a phone-sized window on Linux, and on a real phone, the Sony Xperia XA2, next to LuneOS.

- **Anser** is the system. In the sky, it is the brightest star of Vulpecula, the little fox.
- **Rhea** is its interface. In Greek myth, she is Gaia's daughter, and Gaia was the interface of Firefox OS.

> [!WARNING]
> **This is 1.0 beta, for people who like to build things.** Calls and mobile data have not been tried with an operator
> that accepts the phone. Nothing on it is encrypted, and it does not update itself. Do not make it your only phone.
> [What is safe and what is not](docs/status.md#safety)

## What it does

![Messages, Contacts, E-Mail, Gallery, Music and Clock, with made-up people and pictures](docs/pictures/apps.png)

**Twenty-two apps, written anew.** Phone, Contacts, Messages, E-Mail, Calendar, Camera, Gallery, Music, Video, Clock,
Settings and the rest no longer are the code of 2016. They are built with [Duyo](https://github.com/achunt2143/duyo) and
Rhea's own set of parts, [duyo-packs](https://github.com/achunt2143/duyo-packs). [More about the apps](docs/duyo.md)

**A Home that knows the day.** The time, the date and the next event on top, a search field that finds apps and websites,
and groups that fold into one strip.

**The web as it is now.** Every website runs in the sandbox and with the fixes of Firefox ESR 153.9.0.

**A real phone, on the Xperia XA2:**

| | |
| --- | --- |
| Works | Display and graphics chip, touch, sound, Wi-Fi, both cameras, video in 1080p, location, sensors, sleep with alarms that wake it |
| Works, tried only in part | Bluetooth, hotspot, fingerprint reader, NFC, FM radio, headphones |
| Open | Calls, texts and mobile data: they work against a stand-in modem, and texts arrived with a real card. AT&T, the only operator tried, does not accept this phone |
| Missing | Picture messages, languages other than English, Android apps |

Every part, how it was tried, and what was measured: [docs/status.md](docs/status.md).

## Try it on Linux

You need about 40 GB of disk space, some patience for the engine, and the tools listed under [Build tools](#build-tools).
So far this has been done on one computer only, with Ubuntu, so expect to fit `mozconfig-esr153` to yours.

```sh
git clone https://github.com/achunt2143/anser ~/anser    # the scripts expect it there; a link is enough
cd ~/anser
./get-sources.sh                                         # the engine, the background service and Rhea's parts
(cd rhea/build && npm ci)
(cd src/api-daemon && cargo build --release)             # the background service
./build-esr153.sh                                        # the engine; its log is logs/build-esr153.log
rhea/build.sh                                            # the apps
./run.sh                                                 # a window of 390x844; or ./run.sh 412x915
```

What you do in it is kept in `run/profile-esr153`.

## Put it on a phone

Only the **Sony Xperia XA2 (H3113)** with [LuneOS](https://www.webos-ports.org) on it. LuneOS stays as it is. Anser goes
into the phone's second start-up slot, an app in LuneOS restarts into it, and every restart leads back to LuneOS. That is on
purpose: whatever goes wrong, you get your phone back.

There is no finished image to download. It would contain parts of LuneOS and Sony's drivers, and nobody has checked whether
those may be passed on. You build it from your own phone: [docs/dual-boot.md](docs/dual-boot.md). It is a description for
people who know `fastboot`, not yet a guide for everyone.

## How it is put together

| Folder | What it is | Licence |
| --- | --- | --- |
| `rhea/` | The interface: Gaia 2.6, with a new look | Apache-2.0 |
| `rhea/duyo/` | Rhea's apps, written with Duyo | Apache-2.0 |
| `rhea/compat/` | Stand-ins for the interfaces of Firefox OS that the engine no longer has | Apache-2.0 |
| `rhea/skin/` | The look of what is still Gaia's, icons, wallpaper, the Fira Sans font | Apache-2.0, font OFL-1.1 |
| `engine-esr153/patches/` | The engine: a small application of Anser's own on Firefox ESR 153 | MPL-2.0 |
| `service/patches/` | Anser's changes to the background service | Apache-2.0 |
| `phone/` | Building for the phone, Anser's own system for it, and tests | Apache-2.0 |

`get-sources.sh` puts what belongs to others into `src/`, each at one exact version, with Anser's patches on top:

| Folder | What it is | Licence |
| --- | --- | --- |
| `src/gecko-esr153/` | Firefox ESR 153.9.0 | MPL-2.0 |
| `src/api-daemon/` | The background service, in Rust: apps, settings, contacts | Apache-2.0 |
| `src/duyo-packs/` | The parts that Rhea's apps are drawn with | Apache-2.0 |

## Work on it

```sh
rhea/build.sh clock          # builds one app
node rhea/build/pack.mjs     # enough after a change to rhea/compat or rhea/skin
./dev.sh                     # starts Anser again, with remote control; ./dev.sh stop ends it
cd rhea/duyo && npm test     # the tests of the apps
```

An app can also be opened in any browser, with a pretend phone behind it: `cd rhea/duyo && APP=clock npx vite`.

`rhea/tools/anser.mjs` drives a running Anser: `shot`, `tap`, `swipe`, `js` (in the system) and `app <name>` (inside an app),
joined with `--`. `logfilter.sh` shows the log without the usual noise.

### Build tools

The engine needs what `mozconfig-esr153` names: Mozilla's clang 19, system roots, nasm and sccache in `~/.mozbuild`, a
current Rust from rustup, cbindgen 0.29.4 in `~/.mozbuild/cbindgen-esr153`, and Python 3.12 from pyenv (`env-esr153.sh`).
Its script waits until there is enough memory, since the last step takes much. The apps need Node.js 20.11 or newer.

## Read on

| | |
| --- | --- |
| [Status](docs/status.md) | What works, what does not, what is safe |
| [What 1.0 needs](docs/1.0.md) | The checklist, point by point |
| [Release notes](docs/releases/1.0-beta.md) | What is in 1.0 beta |
| [Plan](docs/plan.md) | Why it is built this way, and the road here |
| [Rhea's apps](docs/duyo.md) | What was written anew, and what was left out |
| [Dual boot](docs/dual-boot.md) | Anser next to LuneOS on one phone |
| [Rhea and Pyxis](docs/pyxis.md) | The same interface on a desktop's display server |

## Thanks

Gaia and Gecko are the work of Mozilla and of many volunteers. KaiOS Technologies and the Capyloon project kept Firefox OS's
engine going for years after that, and Capyloon wrote api-daemon. LuneOS and Halium made the Xperia XA2 a phone on which one
can try such things. Anser is not affiliated with or endorsed by any of them. Licences: [NOTICE](NOTICE).
