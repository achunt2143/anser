# Anser

Anser is an independent revival of Firefox OS. It pairs the original Gaia shell with a new set of web apps and a runtime built on Firefox ESR 153.

![Lock screen, Home, notification tray, Calendar and Settings](docs/pictures/anser.png)

The interface is called **Rhea**. If you used Firefox OS, you'll recognise the round icons, italic headings and edge-to-edge lists. Home now shows your next calendar event, and you can search for an app or open a website from the same field. Pull down the tray to reply to a message, return a missed call or see what's playing.

You can [run Anser in a Linux desktop window](#try-it-on-linux) or explore the [phone port](#running-on-a-phone). Both use the same shell and apps.

> [!WARNING]
> **Anser 1.0 beta is for development and testing.** Calls and general internet access over mobile data remain unverified. Don't rely on Anser for emergency calls. Anser doesn't encrypt local app data or install system updates automatically. Use test accounts and keep a separate phone available. [Security and privacy](docs/status.md#safety)

## Built-in apps

![Messages, Contacts, E-Mail, Gallery, Music and Clock with sample data](docs/pictures/apps.png)

Rhea includes Phone, Contacts, Messages, E-Mail, Calendar, Camera, Gallery, Music, Video and Clock. The apps share a set of [UI components](https://github.com/achunt2143/duyo-packs) built with [Duyo](https://github.com/achunt2143/duyo), TypeScript and React. The shell, Home and keyboard still use Gaia code.

The beta is available in US English. MMS, the SIM toolkit and Android apps are outside the scope of 1.0. See [Rhea's apps](docs/duyo.md) for a breakdown of features and limitations.

## Try it on Linux

The desktop build opens a 390 × 844 window on Wayland. It's the easiest way to explore Rhea, work on an app or test a change to the engine. If there's no video device, the camera uses a test pattern. Mobile service and hardware controls require the phone port.

### Build tools

The build scripts assume an Ubuntu-style environment with a systemd user session and a checkout at `~/anser` (a symlink works). The beta build was tested on one Ubuntu workstation. Allow several tens of gigabytes for source, build output and caches.

Check [mozconfig-esr153](mozconfig-esr153) and [env-esr153.sh](env-esr153.sh) before building. The build uses the following tools.

- Git, curl, tar with xz support, Node.js 20.11 or later at `/usr/bin/node`, and npm
- Python 3.12.12 in `~/.pyenv/versions/` and rustup with stable Rust for Gecko and Rust 1.75.0 for the daemon
- Mozilla's Clang and LLD, NASM, sccache, and the x86-64 Trixie and WASI sysroots under `~/.mozbuild/`
- cbindgen 0.29.4 at `~/.mozbuild/cbindgen-esr153/bin/cbindgen`

### Build and run

```sh
git clone https://github.com/achunt2143/anser ~/anser
cd ~/anser
mkdir -p logs
rustup toolchain install stable 1.75.0
./get-sources.sh
(cd src/api-daemon && cargo +1.75.0 build --release --locked -p daemon)
./build-esr153.sh
(cd rhea/build && npm ci)
./rhea/build.sh
./run.sh
```

The engine build waits for about 8 GB of available memory and pauses under memory pressure. Follow its progress in `logs/build-esr153.log`.

Use `./run.sh 412x915` to change the window size. The build stages apps in `run/profile/webapps`. The desktop runtime uses `run/profile-esr153` for its browser profile.

## Running on a phone

Anser is a standalone phone operating system. It boots directly into Rhea and uses its own system services to control hardware such as the display, cameras and wireless radios.

Tests on the reference device covered touch, Wi-Fi, audio, both cameras, GPS and alarms during suspend. The rear camera recorded 1080p video at about 29.5 fps. Playback still uses software decoding and can drop frames. [Hardware test results](docs/status.md#phone-hardware) distinguish device tests from simulations.

The beta is available as source code. The [phone build notes](docs/dual-boot.md) document the optional dual-boot setup used during development and the device-specific assumptions in the build scripts.

## Development

Run these commands from the repository root after the initial build.

```sh
node rhea/duyo/build.mjs clock  # rebuild Clock
node rhea/build/pack.mjs        # package apps, compatibility code and styles
./dev.sh                       # start with remote control enabled
./dev.sh stop
(cd rhea/duyo && npm test)
```

To preview Clock in a browser with simulated device APIs, run `(cd rhea/duyo && APP=clock npx vite)`. See the [app development guide](rhea/duyo/README.md) for the project structure and test tools.

Use `node rhea/tools/anser.mjs` to capture screenshots, send taps and swipes, or run JavaScript in the shell or an app. `./logfilter.sh` filters the runtime log.

### Source tree

| Path | Contents |
| --- | --- |
| `rhea/apps/`, `rhea/skin/` | Gaia 2.6 shell, original apps, styles, icons and fonts |
| `rhea/duyo/` | Rhea apps and shared TypeScript code |
| `rhea/compat/` | Firefox OS APIs used by the shell and apps |
| `engine-esr153/patches/` | Anser's Gecko application and changes to Firefox ESR |
| `service/patches/` | Changes to Capyloon's Rust service, api-daemon |
| `phone/` | Cross-compilation, system images, hardware services and tests |

`get-sources.sh` fetches pinned versions of Firefox ESR 153.9.0, api-daemon and duyo-packs into `src/` and applies the local patches. It skips existing source directories.

## Documentation

- [Beta release notes](docs/releases/1.0-beta.md) · [Test results and known issues](docs/status.md) · [1.0 checklist](docs/1.0.md)
- [Architecture and project history](docs/plan.md) · [App migration](docs/duyo.md) · [Video recording and playback](docs/video.md)
- [Pyxis desktop integration](docs/pyxis.md) · [Cross-device plans](docs/one-system.md) · [Android app proposal](docs/android-apps-plan.md)

## Credits and licensing

Anser builds on Gaia and Gecko by Mozilla and the Firefox OS community. KaiOS Technologies and Capyloon continued development of Gecko for phones. Capyloon also created api-daemon. The first phone port reused components from LuneOS and Halium.

Anser is independent of these projects. See [NOTICE](NOTICE) for attribution and licensing details.
