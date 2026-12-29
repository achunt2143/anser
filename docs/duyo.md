# Rhea and Duyo

Since 27 December 2026 Rhea is becoming part of the design system of
[Duyo](https://github.com/achunt2143/duyo), a framework for apps in TypeScript
and React by the same author. Two things follow from that:

- **Rhea's look is a pack of Duyo's**, next to its others: about 30 parts such as
  headers with the two feather blades, strips, switches, wheels and pickers, with the
  colours of each family of apps. Any Duyo app can use it.
- **Rhea's apps are written anew with Duyo.** Gaia's code for them goes, and with it, app
  by app, what the compatibility layer and `rhea/skin/apps` hold for it.

The rules of the look stay: circles for what one touches, strips from edge to edge for
the rest, one bold colour per family, thin italic titles.

## How far it is

![Settings, written with Duyo, on the Xperia XA2](progress/2026-12-28-settings-in-duyo.png)

| App | State on 29 December 2026 |
| --- | --- |
| Clock, FM Radio, Wallpaper, Ringtones, Bluetooth, Bookmark, choosing a downloaded file, Emergency alerts | converted |
| Contacts, Phone with its call window, Emergency call | converted |
| Messages | converted |
| Settings | converted |
| Camera, Gallery, Music, Video | converted |
| Search, first-time setup, Calendar | converted |
| E-Mail | converted; the part that fetches and sends mail is still Gaia's, mended |
| Usage, push messages from the operator | converted; tested with stand-in data until Anser counts data bytes or forwards WAP push |
| Lock screen, status bar, tray, task view, Home, keyboard | stay as they are for now: they are the shell, not apps |

![Camera, Gallery and Music in a browser, with invented pictures and songs](progress/2026-12-28-media-in-duyo.png)

The two kinds run side by side, and nothing shows which is which. The converted ones
came to about 23,000 lines and 4,400 they share, in place of about 250,000 of Gaia's; a
part of the difference is what was left out, below. The 60,000 lines of E-Mail's engine stay.

Tried on the Xperia XA2, on its first engine, with a pretend network in place of a SIM card
(`phone/tests/fake_modem.py`): alarms and the timer; calls in and out, a second caller, a
conference; texts; an emergency alert; saving and removing a bookmark; choosing a ringtone
and a wallpaper; and every page of Settings, with the passcode set, wanted by the lock
screen, changed and taken away. On Firefox ESR 153, on a computer: every page of Settings,
the four media apps, and the first pages of the others.

On the phone with Firefox ESR 153: every app opens; a call that comes in over the lock
screen while music plays, which pauses and goes on; the names of the open apps; a photo and
a video in each size. Next to Pyxis's programs, on a computer: going to a program and back,
the volume buttons with a program and with Camera in front, typing and the copy menu.

The media apps, on the same phone: a photo of 12 megapixels that lies on its side, seen
upright, made sepia and saved; a film played, also with the screen turned; songs with
covers, the player in the tray, a pause for a call and on again after it; photos with both
cameras (23 and 8 megapixels), with the volume button, a video, one that was left with Home
while it was made, and a photo handed to Settings. It was dark: how the pictures look by
day has not been judged.

The last four, on the same phone: search from Home; first-time setup from the first page to the
last, without a SIM card; an account in Calendar with its events in month, week and day, and an
event of one's own; an account in E-Mail, reading, answering, and mail that comes while the
screen is off and opens from its notice.

E-Mail and Calendar were tried on a computer against stand-in servers
(`rhea/duyo/apps/email/tests/mail_server.py`). E-Mail: IMAP and POP3, accounts found and set up
by hand, reading with quotes, attachments and web pages in mail, writing, drafts, an address
that is refused, stars, moving, deleting, search, new mail in the background with its notice,
a password that is refused later, a mail asked for by another app. Calendar: days, weeks and
months, repeating events, reminders, and an account whose events are fetched, made, changed
and deleted.

**Not tried:** a real mail or calendar account; E-Mail with ActiveSync (Exchange); the SIM card's
steps in first-time setup with a real card; the camera with the phone held sideways (only its tests cover it), HDR, a real SIM card, a new finger on the reader, Bluetooth with a real device,
FM Radio with headphones, a guest in the hotspot, and dialling from the emergency screen,
which only its own tests cover.

## Left out on purpose

Settings that did nothing on Anser are gone instead of being drawn anew:

- **Settings:** the whole page Accessibility (colour filter, mono sound, screen reader),
  Do Not Track, tracking protection, safe browsing, Firefox Accounts, Find My Device,
  usage reports, the user guide, app permissions, USB storage, "Reset phone", software
  updates, themes and add-ons, achievements, Wi-Fi certificates and WPS, fixed dialling,
  the second SIM card, more languages, and most of the developer switches.
- **Phone:** calling a contact by its place on the SIM card (`12#`), Bluetooth as the
  sound's way out during a call, copy and paste in the number, the second SIM card.
- **Contacts:** import from Facebook, Gmail and Outlook, and to and from the SIM card.
  Files (vCard) work.
- **Messages:** pictures, attachments and subjects. Anser has no picture messages yet.
- **Camera, Gallery, Music, Video:** sending by holding two phones together (NFC), and the
  place where a photo was taken, which Anser never wrote into it. Gallery saves a changed
  photo with at most 12 megapixels.
- **Search:** results from the closed Marketplace, usage counts, Mozilla's preloaded sites, a
  search engine chosen by the SIM card. Words go to the search engine after a short pause, and
  never those of an address or a private window.
- **First-time setup:** the tour, the newsletter, Firefox Accounts, contacts from Gmail and
  Outlook, usage reports, the second SIM card.
- **Calendar:** signing in with Google. Repeating events are shown but, as in Gaia, not made or
  changed. Events are fetched from 30 days back.
- **E-Mail:** the sign-in pages of Google and Microsoft. Google's mail works with a password made
  for one app; Microsoft lets in only programs that are registered with it, and Anser is not.
  Attachments are not forwarded, as in Gaia, but now it says so. Search looks only through the
  mail on the phone.
- **All of them:** languages other than English. Before, too, only English was built.

Some of these were useful on Firefox OS and should come back once something in Anser does
the work: "Reset phone", app permissions, mono sound and the screen reader first.

Two limits come from the engine and not from the apps:

- Gecko 123, the phone's engine until 28 December, played no H.264, so most `.mp4` films did
  not appear in Video there. Firefox ESR 153 plays them. On the phone a film in 720p played
  with about half of its pictures left out. The phone's own videos are WebM.
- A video filmed with the phone held sideways is kept lying on its side.

And one from the phone: its processor compresses the videos, so a film in 1080p has only
about 9 to 12 pictures a second. In 720p it has 23 to 25. The size is chosen in Camera's
options; 1080p is what it starts with. Changing the size starts the camera anew, which takes
nearly 3 seconds, and nothing can be taken until then.

## How it is built

`rhea/duyo` holds the apps; see its [README](../rhea/duyo/README.md). `rhea/build.sh`
builds them along with Gaia's, and `rhea/build/pack.mjs` takes a converted app instead of
Gaia's of the same name. `GAIA_APPS="clock fm" node rhea/build/pack.mjs` packs Gaia's of
these once more, to compare.

Duyo comes from npm (1.4.0). Rhea's look is a package of its own, `@duyojs/rhea`, in the
repository `duyo-packs`, which is expected in `src/duyo-packs`. It is **not published yet**, so
`get-sources.sh` cannot fetch it. Without it, `rhea/build.sh` says so and packs Gaia's apps.

Usage (`rhea/duyo/apps/costcontrol`) and the operator's push messages (`rhea/duyo/apps/wappush`)
were written with `@duyojs/rhea` on 29 December, without adding parts to the pack:
Usage draws its cumulative Mobile and Wi-Fi chart as an SVG `Usage.Chart` kind styled with `--rh-*`
tokens (replacing Gaia's seven stacked `<canvas>` layers and separate `fte.html` and `settings.html`
frames with views on `rhea.Stack`), keeps `widget.html` for the notification tray and
`message_handler.html` for background SMS, call and alarm events, and preserves Vivo and Movistar
prepaid/postpaid configs alongside data-only tracking. WAP Push parses SI, SL and OMA Client
Provisioning XML (`w2` and `w4` APNs and logical/physical proxies), verifies `USERPIN` MACs with
a small built-in SHA-1/HMAC-SHA1 in place of Gaia's bundled CryptoJS, applies WAP-167 out-of-order
and viewed-message rules in IndexedDB, and saves provisioned APNs into `ril.data.cp.apns` and
`ril.data.apnSettings`. Both bring `pretend.ts` stand-ins for browsers and tests.

## Next

1. What only Gaia's apps needed goes: their folders, sheets and what is then unused of the
   compatibility layer.
2. Rhea as a whole design system: the plan is in `duyo-packs`, `docs/next-steps.md`.
