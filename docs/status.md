# Status

As of 28 December 2026. Everything under "Works" was tried on the running
build, in a 390x844 window on Ubuntu (Wayland), mostly by simulated touch.

![Home, Home scrolled, and the tray](progress/2026-12-26-home-and-shade.png)

The apps: [2026-12-26-feathers.png](progress/2026-12-26-feathers.png).

The first modern look, of 24 December, is in
[2026-12-24-before-and-after.png](progress/2026-12-24-before-and-after.png).

## The new engine

Rhea runs on **Firefox ESR 153**: since 27 December on a computer
(`ANSER_ENGINE=esr153 ./run.sh`), since 28 December on the phone.

![Home, Phone, a website, the open apps and Messages](progress/2026-12-27-firefox-esr-153.png)

Tried on the computer, by simulated touch: first-time setup, lock screen, Home (also moving an
icon), tray, task view, every app; typing with corrections, lists, dates, `confirm`,
permission questions, notifications; choosing a picture from the Gallery for a website;
downloads with their notification and the list in Settings; saving a link; new windows,
fullscreen and back by the Home button; video and music, with the player in the tray;
apps and Home coming back after a crash. All pages run in the sandbox.

Tried on the phone, partly with a made-up finger on the real touch panel: unlocking, tray,
opening apps, typing, search, scrolling, a website, both cameras, photos, recording a
video, playing H.264 and VP9, sound, turning the picture, an incoming call from the
stand-in modem, and everything in `phone/tests`.

What the phone needed:

- **The sandbox is on**, but its kernel was built without System V IPC. The engine leaves out
  that one part of the sandbox on such a kernel, and only there.
- **Drawing without the graphics chip** at first: the new engine used up the room that the C
  library keeps for the drivers' thread memory. `phone/anser.sh` makes it larger.
- **Each app has a process of its own.** The engine's remote control had saved test settings
  into the profile, some of which weakened protections. They are gone and no longer come.

- **Apps keep the phone and its screen awake** when they ask (`navigator.requestWakeLock` in
  `rhea/compat/compat.js` and `RheaBus.sys.mjs`, patch 0018). `screen` counts only while the
  app can be seen, and every lock ends on `unlock()`, when the app closes, or when its process
  dies. Tried on the phone with the stopwatch over its 60-second screen timeout, in the
  background, and with `kill -9`.

New with it, on both engines: the keyboard takes touches only where its keys are, by
Rhea's own means; the Home button can be seen in fullscreen; a history suggestion no
longer covers its text with the site's picture. Only on the new one: Rhea hears of
downloads, and a long press on a link can save it.

## Together with Pyxis

Rhea also runs as the shell of [Pyxis](pyxis.md), on a computer in a window:
`./run-with-pyxis.sh`. Pyxis's apps are on Home, and ordinary Linux programs are in the
task view. Rhea's keyboard types into them, its notices are above them, text can be copied
between them and Rhea, and the volume and power keys stay with Rhea. A first proof, not for
daily use.

## Apps written with Duyo

Clock, Contacts, Phone, Messages, Settings, Camera, Gallery, Music, Video, Calendar, E-Mail,
Search, Usage, first-time setup and the small apps (including operator push messages) no longer
are Gaia's but written anew: [duyo.md](duyo.md) says which, what was tried, and
which settings are gone because nothing stood behind them. They have been tried on the
phone, on both engines, and on a computer, also next to Pyxis's programs.

What changed in the system with them, on 28 December:

- **An app in the background knows it.** Since apps keep their last picture for the task
  view, the phone's engine no longer told them that they are hidden. Camera kept the camera
  on, and a second one then made the phone's camera driver crash. Every app is told again
  (`rhea/compat/compat-system.js`).
- **Music pauses for a call** and goes on after it (`rhea/apps/system/js/rhea_sounds.js`).
- **The volume buttons take a photo** while the camera is in front (same file).
- **A video has the size that was chosen.** It always was 1080p
  (`rhea/compat/compat-camera.js`).
- **Phone and Contacts have their own names** in the task view, though they are one app.
- **E-Mail fetches mail.** Until now it could not: the engine has no network connections for
  apps any more, and Gaia's E-Mail is built on them. Apps whose manifest asks for `tcp-socket`
  get them from Anser (`RheaSockets.sys.mjs`, `rhea/compat/compat-socket.js`).
- **Only apps that can open a file are offered for it.** Contacts was offered for every kind.
- **Apps react up to the edge of the screen.** The outermost 20 pixels at the left and right
  belonged to the swipe between apps alone: taps, holding and scrolling were lost there. Now the
  app has the finger from the start, and loses it (`touchcancel`) when it turns out to be a swipe
  (`edge_swipe_detector.js`, `cancelTouch` in `rhea/compat/compat-system.js`).
- **Scroll bars on the phone only show where the page is.** A tap on one made the page jump.
- **Notices on the lock screen** begin below the date on a short screen like the phone's.
  They lay over it.

## The look

Firefox OS at the core, drawn anew: round icons, Fira Sans with thin italic
titles, one bold colour per family of apps with two feather blades in it, and
strips and lists from edge to edge.

- **Home:** the time, the date and the next calendar event on top, then a search
  field that stays while icons scroll. Three columns of icons, and the groups
  Media and Everyday: folded, a group is one strip with its icons small; a tap
  on its name opens it. Calendar's icon has today's date, Clock's the time, and
  a badge says how much is new in an app.
- **Titles:** a tap on an app's title starts a search in that app's colour.
- **Tray:** the time and the date over a blurred view of what is open;
  notifications with a count, and with Reply and Call for messages and missed
  calls; the song with its cover and progress; brightness as one wide bar;
  switches that say what they do ("Off", the name of the Wi-Fi network).
- **Dark mode:** Settings > Display. Websites that support it follow.

## Works

- **Start:** first-time setup on an empty profile, lock screen, home screen.
- **System:** opening, switching and closing apps, status bar, notification
  tray, on-screen keyboard, option sheets and pickers.
- **Camera, Gallery, Video:** take a photo, record a clip, view and play both.
- **Clock:** alarms ring and snooze; timer and stopwatch run.
- **Contacts, Phone, Messages, Calendar, Settings, Music, E-Mail:** open and can
  be used as far as a machine without a SIM card allows.
- **Address bar:** type an address and open it, find apps, get suggestions.
- **Browser:** pages load; date fields, `alert`, `confirm`, `prompt`, site
  sign-in and "Don't share" on a permission question reach the page.

## Does not work yet

- **Picture messages (MMS) and the SIM card's own menu:** not connected.
- **On a computer:** no calls, messages or mobile data; the Wi-Fi and Bluetooth
  screens control nothing; FM Radio says there is no tuner; pages get "position
  unavailable". On the phone these work, see below.
- **Camera picture:** without a webcam it is the engine's moving test picture.
- **Languages:** English (US) only.

- **Groups on Home:** the headings can be folded, but not renamed, added or
  removed.
- **Restart in the power menu:** on a computer it quits Anser but does not start it again. The
  phone restarts, but into LuneOS ([dual boot](dual-boot.md)).

## On the Xperia XA2 (H3113)

Anser is a system of its own there, in the phone's second start-up slot, next to
LuneOS: [dual boot](dual-boot.md). It also runs as an app inside LuneOS
(`anser.sh start`), without the phone's parts below.

| Part | State on 28 December 2026 |
| --- | --- |
| Display, touch, buttons, brightness | work; automatic brightness too |
| Graphics chip | draws everything; see "Speed" |
| Battery | level and charging, at once when a charger comes or goes |
| Sleep | the whole phone stands still while the screen is off, and an alarm wakes it on the second. Measured without a cable: asleep about three quarters of the time |
| Sound | speaker and microphone, checked by recording a tone from an app; each kind of sound has its own volume |
| Headphones | the jack is watched and the sound follows it; the button takes and ends calls. Tried with a pretend headset |
| Vibration | works from apps; checked by its hum in the microphone |
| Wi-Fi | connected to a real network; the list stays put while it searches |
| Hotspot | opens, with a password of its own. No guest has joined yet |
| Bluetooth | switch, search, pairing asked from here, sound to a headset, files. Little of it tried with a real device |
| Cameras | both: photos in full size (23 and 8 megapixels), flash, focus, video with sound in 1080p on the video chip ([video.md](video.md)). Tried in a dark room |
| Clock and time zone | right after a start, and kept |
| Location | from the satellites, for apps that ask |
| Sensors, rotation | turning the screen, light, nearness to the ear |
| Fingerprint | add, name, delete, unlock. The reader was asked for real, the fingers were made up |
| NFC | the reader is found and switches; tags open the browser, a contact or the keypad. Tried with made-up tags |
| FM radio | the tuner answers and plays; needs headphones as its aerial. No station was heard yet |
| Calls, texts, mobile data | connected through ofono. With an AT&T card (28 December 2026) texts arrived; and since the same afternoon a card put in while the phone runs is found, and mobile data connects by itself (AT&T's own DNS answers over IPv4 and IPv6). **AT&T does not accept this phone model**: it lets nothing else through, does not register it for calls over LTE, and has no older network. So calls and real use of data are still to be tried with another operator. Against a stand-in (`phone/tests/fake_modem.py`): calls in and out, waiting, hold, texts, SIM PIN, voicemail, airplane mode, access points |

The parts are the work of small services of the system, `anser-devices` (with one
file per part in `/usr/libexec/anser.d`), `anser-sensors` and `anser-camera`, because Anser itself has no rights over the phone. The engine
talks to them over local sockets (`RheaDevices.sys.mjs`,
`video_capture_anser.cc`). `phone/tests/parts.py` asks each part whether it
answers.

**Speed.** Measured on the display itself, not by the engine's own count
(`phone/tests/shown.c`, with a made-up finger from `finger.c`):

| Gecko 123 | First start | On 27 December |
| --- | --- | --- |
| First picture after a touch | 60-106 ms | 28-68 ms |
| Longest pause, first opening of the tray | 532 ms | 116 ms |
| Longest pause while the tray moves, later | 120-158 ms | 52-130 ms |
| An app opens | 1.15-1.42 s | 1.08-1.20 s |
| It opens again | 0.43-0.51 s | 0.35 s |

What was wrong: the engine's test of the graphics driver failed, so nothing the
driver had prepared was kept (patch 0013); every file from the background
service came 40 ms late (`service/patches/0001`); opening the tray restyled
everything on the screen; the processor slowed down between touches. What is
left: closing the tray with the round button pauses for about 0.1 s, and each app
start spends about 0.3 s in the compatibility layer and in measuring titles.

The new engine is about as fast, measured with the same apps on 28 December. The time is
from the touch on, in milliseconds: the app has opened / it is opened again.

| | Gecko 123 | ESR 153 |
| --- | --- | --- |
| Settings | 1142 / 443 | 1091 / 412 |
| Clock | 1201 / 471 | 1173 / 373 |
| Messages | 858 / 476 | 983 / 388 |
| Calendar | 1224 / 452 | 1362 / 399 |
| Music | 1014 / 497 | 975 / 385 |

**Old pictures on the screen** (the lock screen's clock over Home, dark squares):
the display driver's bridge, libhybris, always says that a buffer is two frames
old (`nativewindowbase.cpp`, "sure :)"), but the phone rotates three. The engine
repaints only what changed since then, so every third small change landed on a
stale picture. Now each frame is drawn in full (`phone/phone.js`); scrolling stays
at 60 pictures per second, with 22 ms as the longest pause. Screenshots by remote
control cannot show this kind of fault, `phone/tests/frames.sh` can.

**Flashes and empty windows** (27 December, found with `frames.sh` and
`flashes.py`): the Wi-Fi switch showed "off" first; pages in Settings slid in
empty; an app's start picture went before there was anything to see; going Home
showed the bare wallpaper; an app that was still open came back white; the status
icons were doubled while unlocking. All cured. Home and the last four apps now keep
their picture while they are away.

**Memory:** about 1.0 of 2.7 GB in use with the whole system. **At rest:** 99% idle.
The kernel does not close apps by itself, and a full memory froze the phone for
minutes. `anser-memory` closes them in time, those in the background first; in the
task view they stay and start again. With 1.7 GB taken by a test program the phone
answered within 0.12 s; with 1.9 GB, which nothing can make up for, Anser itself was
started again (`phone/tests/memory.py`).

The new engine takes about 70 MB more for itself, and still leaves as much memory free. Its
main process grows while apps are changed quickly and shrinks again at rest. On Firefox ESR
153.9.0 (29 December), three rounds of `phone/tests/stress.sh` across 14 apps had 0 crashes and
0 restarts (`856 MB` free), `memory.py` closed 14 of 16 background processes while keeping the
slowest small command at `0.15 s`, and `crashes.py` brought all ten services back in `0.3` to
`5.7 s` with Wi-Fi, Bluetooth and the modem as before.

**After a crash** each service is back within 0.3 to 5 s, sound in up to 11 s, and
what was on is on again (`phone/tests/crashes.py`). Bluetooth stays off if it was off:
until 28 December it came on. Before, Wi-Fi stayed switched off
for good, Bluetooth was blocked, and Home came back only once.

**USB:** the connection to the computer dropped twice within five seconds on 27
December, right after the camera had closed, and a few times earlier that day. It
could not be brought about again: not with 15 more rounds of the camera, nor in the
stress test. The cause is **not known**; the phone was short of memory at the time.
What is new: after a drop the phone plugs itself in again when it came back too slow
(`anser.d/usb.py`), and its USB service is among the last to be closed.

## Not tried

- With a SIM card of an operator that accepts the phone: calls, websites over mobile data,
  picture messages. Also not with the stand-in: the PUK, `*101#` and
  `*#06#`, choosing an operator by hand. Emergency calls were never tried.
- A real finger, a real NFC tag, a real radio station, a guest in the hotspot,
  calls through a Bluetooth headset, pairing asked for by the other device.
- How long the battery lasts over a day.
- A real mail account and a real calendar account: both only against stand-in servers.
- Importing contacts from a memory card.
- A real mouse or touch screen in the window; tests used simulated touch.
- Any phone other than the H3113.

## Safety

Anser is made by very few people, and nobody from outside has examined it. What that means:

**What protects you**

- The engine is Firefox ESR 153.9.0, with that version's security fixes. Websites and apps run in its
  sandbox, each site in a process of its own. (Gecko 123, which `./run.sh` still starts on a computer,
  has neither the fixes nor the sandbox.)
- Certificates that were withdrawn are refused, and dangerous extensions are blocked. Both lists come
  from Mozilla's public server, once a day, without an account. Until 28 December neither was in use,
  though this page only said that they get no updates.
- What is typed in the address bar goes to the search engine only while typing if one said yes to that. It asks
  once; Settings > Search changes it. Private windows never do it.
- The phone's kernel is Linux 4.19 of the line that the Civil Infrastructure Platform still repairs (built
  on 27 November 2026). It comes from LuneOS; a newer one has to be taken over by hand.

**What does not**

- **Nothing is encrypted.** Whoever holds the phone can read its storage, with or without the passcode. On a
  computer, the data is in `run/profile`.
- **No updates by themselves.** A fix reaches you when somebody builds a new version and you install it.
- **No warnings about fake or dangerous websites.** Firefox gets them from Google, for which every maker needs
  an account and a key.
- **Sony's drivers** for graphics, camera, Wi-Fi and the modem had their last fixes in February 2021. The
  processor is open to Spectre and Meltdown, as the kernel says itself.
- Bundled apps get the permissions in their manifests without asking, and may open windows.

So: use accounts whose loss you could bear, and nothing on the phone that a finder must not see. A new user
reads the short form at the end of the first-time setup and in Settings > Device Information > Safety.

## Removed from Gaia 2.6

- Contact import from Gmail and Outlook: it used sign-ins that no longer exist.
- App suggestions from the Firefox Marketplace, which has closed; the address
  bar would have sent it every word.
- Usage statistics, crash reports, the newsletter and the video tour.

## Known rough edges

- A profile from before 26 December keeps its old order on Home, without the
  groups.
- Changing quickly between apps holds about 7 MB more each time, which comes back
  after a few seconds of rest.
- The phone plays H.264 in 720p with about half of the pictures left out, on the
  processor; ways to move playing to the video chip are compared in [video.md](video.md).
- When Home starts anew, the calendar and the clock come a moment after the others.
- The log shows `NO_SUBSCRIBERS`, "No port for MediaPlaybackWidget" and
  "Failed to retrieve icon". No visible effect has been found.
- The old engine's user agent still says `Firefox/123.0 B2GOS/4.0`. The new one says
  `Mobile`, so websites send their phone pages.
- On the old engine, a page in fullscreen sits a little too low.
- A swipe between apps that begins on a row which scrolls sideways moves that row, too: the
  engine scrolls it by itself, before anybody can tell it that the finger is Rhea's.
- On the old engine, a touch in the outermost 20 pixels at the left and right never reaches
  an app.
- Android's own programs, such as `dumpsys`, must not be started from `adb shell` on the phone:
  one that crashes starts a crash reporter that crashes, too, and so on without end.

## Next

**What 1.0 needs, point by point, is in [1.0.md](1.0.md).** The longer list:

1. The new engine for `./run.sh`, too, and Gecko 123 goes.
2. One source for this engine and Pyxis's: [pyxis.md](pyxis.md).
3. On the Xperia XA2: try calls, texts and mobile data with a SIM card, then
   picture messages. The Pixel 6a can follow.
4. Android apps: [android-apps-plan.md](android-apps-plan.md).
