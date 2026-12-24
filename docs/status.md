# Status

As of 24 December 2026. Everything under "Works" was tried on the running
build, in a 390x844 window on Ubuntu (Wayland), mostly by simulated touch.

![Before and after](progress/2026-12-24-before-and-after.png)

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

## Not tried

- Setting up a real mail account, and calendar sync.
- Importing contacts from a memory card.
- A real mouse or touch screen in the window; tests used simulated touch.
- Any phone.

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

- The log shows `NO_SUBSCRIBERS`, "No port for MediaPlaybackWidget" and
  "Failed to retrieve icon". No visible effect has been found.
- The engine's user agent still says `Firefox/123.0 B2GOS/4.0`.

## Next

1. Move to a supported engine: Firefox ESR 153, with Anser's changes as patches.
2. Turn the sandbox back on.
3. First phone: Pixel 6a through Halium. See [plan.md](plan.md).
