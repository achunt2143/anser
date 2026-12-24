# Anser: Firefox OS revival plan

2026-12-24. Based on a read-only review of `STUFF/fxos`, `~/geckos`, and the public upstream repos. Nothing was built.

## Names

Decided 2026-12-24.

- **Anser** is the OS, the GitHub repo and the app ID prefix (`org.anser.*`). Anser is the brightest star in Vulpecula, "the little fox".
- **Rhea** is the interface: lock screen, home screen and built-in apps. In Greek myth, Rhea is Gaia's daughter.
- **Gaia 2.6** stays credited as the original, with its license notices kept.

Only quick web searches were done. Check trademarks, domains and the GitHub name before going public.

## Recommendation

Run the **Gaia 2.6** interface on a **modern Gecko with the B2G layer**, on ordinary Linux first. Add phones later through Halium. Don't try to build the old Android base (Gonk) again.

| Layer | Use | Instead of |
|---|---|---|
| Interface | Gaia `v2.6` (July 2016) | Gaia `master`, which you have now |
| Engine, first | gecko-b2g 123 (KaiOS/Capyloon) | Gecko 44/48 from 2016 |
| Engine, later | B2G layer moved to Firefox ESR 153 | staying on 123 |
| System services | `api-daemon` first, Pyxis services later | the removed `navigator.moz*` code in Gecko |
| Hardware | desktop Linux, then Halium on the Pixel 6a | AOSP 6 or 10 with Gonk |

## What the review found

### 1. You were working from the wrong Gaia branch

Both `gaia` and `moz_gaia` are `master` from September 2016. By then most apps had been removed.

| Branch | Matching Gecko | App folders | Last commit |
|---|---|---|---|
| `v2.5` | 44 | 35 | 2016-05-24 |
| **`v2.6`** | 48 | 34 | 2016-07-29 |
| `master` | none | 8 | 2016-09-21 |

`master` still has dialer, homescreen, keyboard, search, settings and system. It lacks SMS, camera, music, gallery, calendar, email, clock, first-run setup and more. `v2.6` is the last branch with the full phone suite.

### 2. Each earlier attempt stopped for a specific reason

| Tree | What it is | Where it stopped |
|---|---|---|
| `b2g/B2G` | Your Android 6.0.1 port of the original B2G | Barely started building. The `gecko` folder is empty. |
| `b2gOS/B2G` | Android 10, Gecko 123 | Makefile stage: `api-daemon: No source files specified` |
| `gapyloon/B2G` | Capyloon, Android 10, Gecko 123 | Step 7,287 of 79,991, after all the Nutria apps had packaged |

Capyloon was stopped by two problems on the build machine, not by the OS code:

- **`cannot find -lunwind`** while building `ipfsd`. The build used Rust 1.91; the project last pinned 1.69. NDK r21d has no `libunwind` for x86_64. The README workaround solves the opposite case, so it would not have helped. Likely fix: use the pinned Rust, or add a small `libunwind.a` linker script that points to `libgcc`.
- **`pyenv: Argument list too long`**. The log shows `python3` and `bash` calling each other repeatedly, which points to the pyenv shim looping inside Android's build. Likely fix: put `/usr/bin` ahead of the pyenv shims for that build.

Neither fix has been tested.

### 3. Upstream has gone quiet

| Repo | Last push |
|---|---|
| kaiostech/gecko-b2g (Gecko 123) | 2024-08-15 |
| capyloon/nutria | 2024-08-14 |
| capyloon/gecko-b2g (Gecko 123) | 2024-08-01 |
| capyloon/B2G | 2023-12-27 |
| mozilla-b2g/gaia | archived |

The code is a good starting point, but nobody upstream will supply security updates. That is why the ESR 153 step matters.

### 4. The missing APIs are a manageable list

Gaia 2.6 has about 510,000 lines of app and shared code, tests excluded. It makes roughly 1,090 calls to about 35 device APIs that modern Gecko no longer has. Eight of them account for 78%:

| Old API | Calls | Modern replacement |
|---|---|---|
| `mozSettings` | 320 | api-daemon `settings` |
| `mozApps` | 108 | api-daemon `apps` |
| `mozMobileConnections` | 105 | `navigator.b2g.mobileConnections` |
| `mozSetMessageHandler` | 92 | service worker system messages |
| `mozIccManager` | 74 | `navigator.b2g.iccManager` |
| `mozContacts` | 57 | api-daemon `contacts` |
| `getDeviceStorage` | 49 | B2G device storage |
| `mozTelephony` | 44 | `navigator.b2g.telephony` |

So one compatibility script, loaded before each app, can cover most of this without rewriting the apps. Other old features also need work:

- `<iframe mozbrowser>` (about 210 references, mostly in the system app) becomes gecko-b2g's `<web-view>`.
- `document.registerElement`, `createShadowRoot` and `<content>` (about 125 uses) need converting to current web components.
- `MozActivity` (87 uses) becomes `WebActivity`.

### 5. Pyxis already solves several of the hard parts

- A Gecko ESR 153 build with a small, reproducible patch series (59 patched upstream files)
- A custom app URL scheme and a privileged page-to-system bridge
- Working services for settings, network, audio, media, notifications, power and time

Pyxis gives each app its own compositor window, while Gaia's system app holds every app inside itself. Gaia therefore needs the B2G front end and `<web-view>`; it can't simply run inside Vela.

## Phases

Each phase ends in something you can see working.

**0. Preserve.** Move the files safely (next section), and put a full `v2.6` clone on StuffLinux.
*Done when:* your uncommitted edits are committed and pushed, and symlinks show up as symlinks in the copies.

**1. Reference.** Run Mozilla's Linux build of B2G 37 (Firefox OS 2.2), still on archive.mozilla.org, in a container. It is the newest Linux desktop build I found; it is older than 2.6 but shows how things should behave.
*Done when:* the old home screen runs and you have reference screenshots.

**2. Modern engine on the desktop.** Build gecko-b2g 123 with `mozconfig-b2g-desktop` and run Nutria on it. This skips Android entirely.
*Done when:* Nutria's home screen opens in a window on your PC.

**3. Gaia boots.** Replace Nutria's system app with Gaia 2.6's. Convert manifests, `mozbrowser` and web components, and write the first part of the compatibility script (settings, apps, messages).
*Done when:* lock screen, home screen and Settings work, and Clock opens.
*This is the main go/no-go point: it proves or disproves the whole approach.*

**4. Apps in batches.**
1. Clock, Calendar, Music, Video, Gallery
2. Keyboard, Contacts, Camera, Browser/Search
3. Dialer, SMS and SIM settings, against a simulated modem

Leave out Marketplace, Find My Device, Firefox Sync, FM and NFC, because their servers or hardware support are gone or uncertain.

**5. Move to ESR 153.** Port `b2g/` (about 60,000 lines) and only the needed parts of `dom/b2g` (about 270,000), using the patch workflow from Pyxis. Skip the Android-only code in `dom/system/gonk`, `widget/gonk` and `hal/gonk` (about 190,000 lines).
*This is the hardest engine work, which is why it waits until Gaia is proven.*

**6. Phone.** Use Halium on the Pixel 6a, building on your LuneOS work. Connect calls and SMS through oFono. Capyloon's own Pixel 6a and Android 13 image targets are the fallback.

## Before you move the files

1. **Mount STUFF with `ntfs-3g` first.** Symlinks there are stored in a form your current `ntfs3` mount shows as small text files starting with `IntxLNK`. Copying now would make that damage permanent. The B2G trees depend on symlinks.
2. **The three B2G trees have no `.repo` folder.** Their sub-projects have lost their git history and can't be synced or updated. Keep them as reference, or fetch again; don't expect them to build as they are.
3. **StuffLinux has 69 GB free and an Android build was filling it.** I couldn't get sizes for the B2G trees, so check them before copying.
4. **Expanding StuffLinux is a risky resize.** It sits after STUFF on the disk, so taking space from STUFF means moving the start of StuffLinux and rewriting about 1.1 TB. Back up first, stop all builds, and do it from a live USB.
5. **One unpushed commit:** `platform_bionic` is 1 ahead and 1 behind your GitHub copy. It is a KaiOS timezone commit, so probably not your own work.

Worth moving first: `b2g-manifest` (your Android 6 port), `platform_build` (branch `b2g2`), and `gaia`. **Your `gaia/Makefile` edits are uncommitted**, so that copy on STUFF may be the only one. They point the build at the B2G 37 download. Commit them before moving anything.

## Main risks

- **Security:** Gecko 123 dates from early 2024. Keep phases 2 to 4 to development use only.
- **Gaia's age:** the API counts come from a text search. Behaviour changes in the engine will add problems that a search can't show.
- **Calls and SMS:** these are the least certain part on any Halium phone.
- **Branding:** Mozilla owns the Firefox name, so use Anser and Rhea in anything public.
