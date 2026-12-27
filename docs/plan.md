# Plan

Anser brings back Firefox OS: its interface, on an engine of today. It is an
experiment, but one that should last. Written 24 December 2026, brought up to date on
27 December.

- **Anser** is the system, the repository and the app ID prefix (`org.anser.*`).
  Anser is the brightest star in Vulpecula, "the little fox".
- **Rhea** is the interface: lock screen, Home and the built-in apps. In Greek myth,
  Rhea is Gaia's daughter.

## What it is made of, and why

| Layer | Used | Instead of |
| --- | --- | --- |
| Interface | Gaia 2.6 (July 2016) | 2.5; or the last `master`, which had lost most of the apps |
| Engine, now | gecko-b2g 123 | Gecko 48 of 2016, which belonged to Gaia 2.6 |
| Engine, next | Firefox ESR 153, with what Anser needs on top | staying on 123 |
| Service | `api-daemon`, for apps and settings | the device interfaces that Gecko dropped |
| Phone | the drivers and base system of LuneOS (Halium) | building Android with Gonk |

**Why not the engine of 2016?** It has missed ten years of security fixes, many of
today's sites do not work in it, and on phones it was built into Android versions of
that time.

**Why gecko-b2g 123?** Mozilla took the Firefox OS part out of Gecko after 2016. KaiOS
carried it on up to 123, and Capyloon built on that. It was the newest engine found
that can still run one system app that holds all others, which is how Gaia works. It
showed that Gaia can live on a modern engine. Nobody has worked on it since August
2024, so it gets no security fixes: it is a stepping stone.

## The missing interfaces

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

## The way to a modern engine

Anser's engine work moves to **Firefox ESR 153**, the base that
[Pyxis](https://github.com/achunt2143/pyxis) already uses for its engine, Vela. Both
will share one repository: the exact version of Firefox, the way to build it, and three
sets of patches, one for both and one for each. A security update is then done once.

gecko-b2g is **not** rebased from 123 to 153. The start is a clean ESR 153, and only
what Rhea uses is carried over:

1. **It starts.** The `b2g/` front end (about 107,000 lines, a good part of it
   settings pages and scripts) builds on 153 and shows Rhea's system app.
2. **Apps open.** `<web-view>`, app processes, and Anser's own link between pages and
   system (`RheaBus`, `RheaDevices`).
3. **What Rhea needs of `dom/b2g`** (290,000 lines, most of it not used here, since
   calls, Wi-Fi and the other parts come from Anser's own services).
4. **Anser's 22 changed files** in Gecko's core: cameras, touch, graphics on Android's
   drivers. Some may no longer be needed.
5. **The phone**, measured against `docs/status.md`: as fast as now, and `phone/tests`
   pass.
6. **The sandbox** is turned on, and gecko-b2g 123 goes.

Left out: `dom/system/gonk`, `widget/gonk` and `hal/gonk`, about 190,000 lines for
Android.

Until then, 123 gets repairs only. A copy of it as it was when Anser began is at
[achunt2143/gecko-b2g](https://github.com/achunt2143/gecko-b2g); nothing is developed
there.

## How changes to other projects are kept

As patches in this repository (`engine/patches`, `service/patches`) on one exact
version. `get-sources.sh` puts the two together.

## Risks

- **Security:** Gecko 123 is from early 2024 and runs without its sandbox. It is for
  development, not for everyday accounts.
- **Size of the move:** the system-app side of Gecko was not kept up by Mozilla after
  2016, and 30 versions lie between 123 and 153.
- **Calls and texts** have only been tried against a stand-in.
- **Names:** trademarks and domains for Anser and Rhea have not been checked.
