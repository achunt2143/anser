# Status

As of 26 December 2026. Everything under "Works" was tried on the running
build, in a 390x844 window on Ubuntu (Wayland), mostly by simulated touch.

![Home, Home scrolled, and the tray](progress/2026-12-26-home-and-shade.png)

The apps: [2026-12-26-feathers.png](progress/2026-12-26-feathers.png).

The first modern look, of 24 December, is in
[2026-12-24-before-and-after.png](progress/2026-12-24-before-and-after.png).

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

- **Phone functions:** no calls, messages, mobile data or SIM card. Usage only
  says "No SIM card".
- **Wi-Fi and Bluetooth:** on a computer the screens control nothing; the build
  uses the computer's own connection. On the phone Wi-Fi works, see below.
- **FM Radio:** says there is no tuner.
- **Location:** pages get "position unavailable". Mozilla's location service has
  shut down and nothing replaces it here.
- **Camera picture:** without a webcam it is the engine's moving test picture.
- **Languages:** English (US) only.

- **Groups on Home:** the headings can be folded, but not renamed, added or
  removed.
- **Restart in the power menu:** quits Anser but does not start it again.

## On the Xperia XA2 (H3113)

Anser is a system of its own there, in the phone's second start-up slot, next to
LuneOS: [dual boot](dual-boot.md). It also runs as an app inside LuneOS
(`anser.sh start`), without the phone's parts below.

| Part | State on 26 December 2026 |
| --- | --- |
| Display, touch, buttons, brightness | work |
| Graphics chip | draws everything; see "Speed" |
| Battery | level and charging, at once when a charger comes or goes |
| Sound | speaker and microphone, checked by recording a tone from an app; each kind of sound has its own volume |
| Headphones | the jack is watched and the sound follows it; not tried with a headset |
| Vibration | works from apps; checked by its hum in the microphone |
| Wi-Fi | switch, list, password, wrong password. **A real connection is not tried**: it needs the network's password |
| Cameras | both: preview, photos of 1920x1080, video with sound. Tried in a dark room only. Not yet the full 23 and 8 megapixels, nor flash and focus |
| Clock and time zone | right after a start, and kept |
| Modem | starts and answers ofono; no SIM card was in the phone. **Rhea's Phone and Messages are not connected to it** |
| Bluetooth, GPS, FM radio, fingerprint, sensors, rotation | not connected |

The parts are the work of two small services of the system, `anser-devices` and
`anser-camera`, because Anser itself has no rights over the phone. The engine
talks to them over local sockets (`RheaDevices.sys.mjs`,
`video_capture_anser.cc`). `phone/tests/parts.py` asks each part whether it
answers.

**Speed.** Measured on the display itself, not by the engine's own count
(`phone/tests/shown.c`, with a made-up finger from `finger.c`):

| | First start | Now |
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

**Memory:** about 1.0 of 2.7 GB in use with the whole system. **At rest:** 99% idle.

## Not tried

- The tray's switches with a real Wi-Fi or mobile network; Reply and Call were
  tried with made-up messages and missed calls.
- Setting up a real mail account, and calendar sync.
- Importing contacts from a memory card.
- E-Mail beyond its first page, and calls: both only by their styles.
- A real mouse or touch screen in the window; tests used simulated touch.
- Any phone other than the H3113.

## Safety

**Do not use this for everyday browsing or for real accounts.**

- The engine is Gecko 123, from early 2024, without the security fixes made
  since.
- It is built with `--disable-sandbox`, so a hostile page has less in its way.
- Mozilla's remote settings updates are off (`services.settings.server` is a
  dummy), so block lists do not refresh.
- Bundled apps get the permissions in their manifests without asking, and may
  open windows.
- App data in `run/profile` is not encrypted.
- Search suggestions are on, as in Gaia 2.6: what is typed in the address bar
  goes to the chosen search engine (Google at first). Settings > Search turns
  it off.

## Removed from Gaia 2.6

- Contact import from Gmail and Outlook: it used sign-ins that no longer exist.
- App suggestions from the Firefox Marketplace, which has closed; the address
  bar would have sent it every word.
- Usage statistics, crash reports, the newsletter and the video tour.

## Known rough edges

- A profile from before 26 December keeps its old order on Home, without the
  groups.
- The log shows `NO_SUBSCRIBERS`, "No port for MediaPlaybackWidget" and
  "Failed to retrieve icon". No visible effect has been found.
- The engine's user agent still says `Firefox/123.0 B2GOS/4.0`.

## Next

1. Move to a supported engine: Firefox ESR 153, with Anser's changes as patches.
2. Turn the sandbox back on.
3. On the Xperia XA2: calls and messages through ofono (needs a SIM card),
   Bluetooth, full-size photos. The Pixel 6a can follow.
4. Android apps: [android-apps-plan.md](android-apps-plan.md).
