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
- **Wi-Fi and Bluetooth:** the screens are there, but they control nothing. The
  build uses the computer's own connection.
- **FM Radio:** says there is no tuner.
- **Location:** pages get "position unavailable". Mozilla's location service has
  shut down and nothing replaces it here.
- **Camera picture:** without a webcam it is the engine's moving test picture.
- **Languages:** English (US) only.

- **Groups on Home:** the headings can be folded, but not renamed, added or
  removed.
- **Restart in the power menu:** quits Anser but does not start it again.

## On the Xperia XA2 (H3113)

Anser runs as an app inside LuneOS, from its own folder `/userdata/anser`;
nothing in LuneOS or in the start-up slots is changed. How to: `phone/build-engine.sh build`,
`phone/build-daemon.sh`, `phone/make-kit.sh`, `phone/push.sh`, then on the phone
`sh /userdata/anser/anser.sh start` (or `stop`, `log`).

- **Seen working on the phone's screen (26 December):** first-time setup, lock
  screen, Home, tray, Phone's keypad, Messages, Music, Browser's first page,
  Camera with the engine's test picture. Settings opened by finger.
- **Drawn by the graphics chip** (Adreno 508): Home scrolls at 52-61 frames per
  second, the tray opens at 55. Needs engine patch 0011. Without the chip: twice
  the processor load and the tray at 40-49.
- **Memory:** about 300 MB. **Processor with the display off:** 0%.
- **Not connected yet:** calls, SMS, Wi-Fi and Bluetooth switches, brightness,
  battery level, camera, sound not tried.
- Anser does not start by itself after the phone restarts, and has no icon in
  LuneOS.
- LuneOS gives the window 1080x1656, not the whole screen.
- **Its own system for the second slot** ([dual boot](dual-boot.md)): built, and
  started on a virtual phone with the XA2's partition table, from slot B up to
  Anser's window; LuneOS was the next system again, and its files untouched. The
  virtual phone has no Android drivers, screen or touch. Not started on the
  phone, and no slot written.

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
3. First phone: Sony Xperia XA2, next to LuneOS. See
   [xperia-xa2-plan.md](xperia-xa2-plan.md). The Pixel 6a can follow.
