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

| App | State on 28 December 2026 |
| --- | --- |
| Clock, FM Radio, Wallpaper, Ringtones, Bluetooth, Bookmark, choosing a downloaded file, Emergency alerts | converted |
| Contacts, Phone with its call window, Emergency call | converted |
| Messages | converted |
| Settings | converted |
| Camera, Gallery, Music, Video | converted |
| Calendar, E-Mail, Search, first-time setup | still Gaia's |
| Usage, push messages from the operator | still Gaia's, and nothing on Anser gives them data |
| Lock screen, status bar, tray, task view, Home, keyboard | stay as they are for now: they are the shell, not apps |

![Camera, Gallery and Music in a browser, with invented pictures and songs](progress/2026-12-28-media-in-duyo.png)

The two kinds run side by side, and nothing shows which is which. The converted ones
came to about 16,000 lines and 3,600 they share, in place of about 190,000 of Gaia's; a
part of the difference is what was left out, below.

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

**Not tried:** the camera with the phone held sideways (only its tests cover it), HDR, a real SIM card, a new finger on the reader, Bluetooth with a real device,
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

Duyo itself is expected in `src/duyo`. The pack is on its branch `feat/rhea-pack`, which
is **not published yet**, so `get-sources.sh` cannot fetch it. Without `src/duyo`,
`rhea/build.sh` says so and packs Gaia's apps.

## Next

1. The apps that are still Gaia's: Calendar and E-Mail, then Search and first-time setup.
2. What only Gaia's apps needed goes: their folders, sheets and what is then unused of the
   compatibility layer.
3. Rhea in Duyo Designer, so that such apps can be drawn and not only written.
