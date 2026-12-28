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
| Interface | Gaia 2.6 (July 2016), its apps moving to Duyo | 2.5; or the last `master`, which had lost most of the apps |
| Engine on the phone | gecko-b2g 123 | Gecko 48 of 2016, which belonged to Gaia 2.6 |
| Engine, new | Firefox ESR 153, with what Anser needs on top | staying on 123 |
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

## Rhea joins Duyo

Decided on 27 December 2026: Rhea's look becomes a pack of Duyo's design system, and all
of its apps are written anew with Duyo. The everyday ones are done, among them Phone,
Contacts, Messages and Settings, and so are Camera, Gallery, Music and Video. Calendar and
mail are next. Later, Duyo Designer learns to draw Rhea's apps. How far it is and what was
left out: [duyo.md](duyo.md).

This also settles most of the table above: what an app needs from the phone it asks for
through a small kit, and the compatibility layer shrinks with every app that moves.

## The way to a modern engine

Anser's engine work moves to **Firefox ESR 153**, the base that
[Pyxis](https://github.com/achunt2143/pyxis) already uses for its engine, Vela. Anser
stays a system of its own and shares that base. Later, both can share one repository:
the exact version of Firefox, the way to build it, and three sets of patches, one for
both and one for each. A security update is then done once. The two sets fit together,
and Rhea runs on Pyxis's display server, with Pyxis's apps on its Home: [pyxis.md](pyxis.md).
Where that may lead: [one-system.md](one-system.md).

gecko-b2g is **not** rebased from 123 to 153. Its front end was not carried over either:
what Rhea needs of it fits into an application of its own, `anser/`, of about 4,600
lines, next to `browser/` in a clean ESR 153. Eight patches make the difference, in
`engine-esr153/patches`; outside `anser/` they change ten files.

1. **It starts.** Done on 27 December 2026.
2. **Apps open,** each in a process of its own. Done.
3. **What Rhea needs of the engine:** keyboard, lists and pickers, questions,
   notifications, files, downloads, fullscreen, the picture for the task view. Done, and
   tried on a computer.
4. **The sandbox is on.** Done, as strict as Firefox has it on Linux.
5. **The phone.** Not begun. It needs a build for 64-bit ARM and the last of the old
   changes: the keyboard under LuneOS's display server, the camera, touch. The measure is
   `docs/status.md`: as fast as now, and `phone/tests` pass.
6. **gecko-b2g 123 goes.**

Until then, the phone stays on 123, which gets repairs only. A copy of it as it was when
Anser began is at [achunt2143/gecko-b2g](https://github.com/achunt2143/gecko-b2g);
nothing is developed there.

## How changes to other projects are kept

As patches in this repository (`engine/patches`, `engine-esr153/patches`, `service/patches`) on one exact
version. `get-sources.sh` puts the two together.

## Risks

- **Security:** Gecko 123, still on the phone, is from early 2024 and runs without its
  sandbox. It is for development, not for everyday accounts.
- **The phone's drivers:** the new engine has not run on them yet.
- **Calls and texts** have only been tried against a stand-in.
- **Names:** trademarks and domains for Anser and Rhea have not been checked.
