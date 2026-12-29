# Anser 1.0 beta test report

29 December 2026 · Firefox ESR 153.9.0

The desktop and phone builds share the same interface. The desktop tests cover app behaviour and browser integration. The phone tests also exercise the display, power management and hardware services. The biggest gaps are carrier testing and battery life over a full day.

![Lock screen, Home, notification tray, Calendar and Settings](progress/2026-12-29-anser.png)

## Desktop

Tests ran in a 390 × 844 Wayland window on Ubuntu, mostly with simulated touch. They covered the following workflows.

- Complete first-time setup, unlock the screen, rearrange icons, open every app and switch between tasks.
- Type with autocorrection, use date and list pickers, respond to dialogs and permission requests, and open notifications.
- Load websites, sign in, upload a photo from Gallery, save a link and find a download in Settings.
- Open a new window, enter fullscreen and return Home. Play music and video and use the controls in the tray.
- Restart Home and apps after a crash.

The desktop build doesn't control the host's Wi-Fi or Bluetooth. It has no cellular service, FM tuner or location fix. Without a video device, Camera displays a moving test pattern. The separate [Pyxis experiment](pyxis.md) also tested Linux applications alongside Rhea.

![Home, Phone, a website, task view and Messages](progress/2026-12-27-firefox-esr-153.png)

## Phone hardware

Tests ran on a Sony Xperia XA2 (H3113) booted directly into Anser. The [dual-boot configuration](dual-boot.md) kept LuneOS in the other slot for recovery. Some tests injected touch events or simulated hardware input. Running Anser as a window inside LuneOS doesn't start the full set of phone services.

| Feature | What the tests established |
| --- | --- |
| Display and controls | GPU rendering, touch, physical buttons, rotation, manual and automatic brightness worked. |
| Battery and suspend | Charging status updated on connection and removal. The unplugged phone spent about three quarters of the observation period suspended. An alarm woke it on time. |
| Wake locks | With the stopwatch visible, the screen stayed on past the 60-second timeout. Tests covered backgrounding, unlocking, closing the app and killing its process. |
| Audio and vibration | The microphone picked up a test tone from the speaker and the vibration motor. The system supports separate volume levels by audio category. |
| Wi-Fi and hotspot | Wi-Fi connected to a network. The hotspot started with a password. No client joined during testing. |
| Cameras | Front and rear stills at 8 and 23 MP respectively, flash, focus and 1080p recording with audio. Tests ran in low light. [Video measurements](video.md) |
| Time, location and sensors | Clock and time zone persisted across boots. GPS, light, proximity and orientation events reached the system. |
| Bluetooth | Controls are in place for discovery, pairing, headset audio and file transfer. Physical device coverage was limited. |
| Wired headset | Simulated insertion and button events exercised audio routing and call controls. |
| Fingerprint | The service communicated with the reader. Enrolment, naming, deletion and unlock used simulated fingerprints. |
| NFC | The reader switched on and off. Simulated tags opened a web page, contact or phone number. |
| FM radio | The tuner responded. Reception with headphones as an antenna remains unverified. |

### Calls, SMS and mobile data

On 28 December, the test phone detected an AT&T SIM inserted while Anser was running. It received SMS messages and connected to mobile data automatically. The carrier's DNS servers responded over IPv4 and IPv6. The phone didn't register for voice over LTE, and the test didn't establish general internet access.

**Voice calls, outgoing SMS and mobile browsing still need end-to-end tests on a compatible network.** Emergency calling is unverified. MMS and the SIM toolkit aren't connected.

The [simulated modem](../phone/tests/fake_modem.py) exercised incoming and outgoing calls, call waiting, hold, SMS, SIM PIN, voicemail, airplane mode and access point selection. One test delivered an incoming call over the lock screen while music was playing. Playback paused and resumed after the call.

### Device integration

Anser runs as a dedicated user. Services including `anser-devices` and `anser-camera` expose hardware functions over local sockets. The engine connects through `RheaDevices.sys.mjs` and `video_capture_anser.cc`. The [hardware checks](../phone/tests/parts.py) test whether services respond. For features like NFC, a successful response still leaves physical tag handling to verify.

## Performance

### App launch times

The following measurements start at the tap. Each cell gives the first launch and subsequent reopen time in milliseconds on 28 December. The earlier Gecko 123 build provides a baseline.

| App | Gecko 123 (ms) | ESR 153 (ms) |
| --- | --- | --- |
| Settings | 1142 / 443 | 1091 / 412 |
| Clock | 1201 / 471 | 1173 / 373 |
| Messages | 858 / 476 | 983 / 388 |
| Calendar | 1224 / 452 | 1362 / 399 |
| Music | 1014 / 497 | 975 / 385 |

First launches varied by app. All five reopened faster on ESR 153 in this run.

### Display latency

Earlier tests with Gecko 123 used `phone/tests/finger.c` to inject input and `shown.c` to measure frames on the display.

| Measurement | Initial build | 27 December |
| --- | --- | --- |
| Touch to first frame | 60–106 ms | 28–68 ms |
| Longest pause on first tray opening | 532 ms | 116 ms |
| Longest pause on subsequent openings | 120–158 ms | 52–130 ms |
| First app launch | 1.15–1.42 s | 1.08–1.20 s |
| Reopen | 0.43–0.51 s | 0.35 s |

Changes included fixing the graphics driver probe, removing a 40 ms delay when serving files, reducing style recalculation and adjusting CPU scheduling after touch input.

One rendering bug left the lock screen clock visible over Home. The display bridge reported a buffer age of two frames while the display rotated through three buffers. Redrawing the full frame fixed the stale pixels. The scrolling test still reached 60 fps with a maximum pause of 22 ms. Use `phone/tests/frames.sh` to inspect the displayed frames. Engine screenshots miss this issue.

### Memory and recovery

On 29 December, three passes of `phone/tests/stress.sh` across 14 apps on ESR 153.9.0 finished without a crash or restart, with 856 MB free. Rapid app switching temporarily increased memory use.

Under pressure, `anser-memory` closes background processes first. Their cards remain in the task view so the apps can restart. In `memory.py`, 14 of 16 background processes closed and the slowest probe took 0.15 seconds. In an earlier test, allocating 1.9 GB forced Anser itself to restart.

In `crashes.py`, all ten tested services restarted within 0.3–5.7 seconds. Wi-Fi, Bluetooth and modem state survived the test. Earlier runs took up to 11 seconds to restore audio.

## Safety

**Use test accounts and keep sensitive data off the device.** Anser hasn't had an independent security review.

- **Local storage.** Anser doesn't encrypt app data at rest. The lock screen passcode doesn't protect files from someone with direct storage access. Desktop data includes the runtime profile in `run/profile-esr153`.
- **Updates.** Engine, kernel and system updates require a new build and manual installation. The test configuration used a LuneOS 4.19 kernel and older vendor drivers. Updating Gecko doesn't update those drivers.
- **Web content.** The beta uses Gecko's content sandbox. The phone patch skips creating an IPC namespace when both the namespace and System V IPC are absent and user namespaces are available. Mozilla Remote Settings supplies certificate revocation and blocklist data. Phishing and malware site warnings are disabled.
- **App permissions.** Bundled apps receive manifest permissions automatically and can open windows.
- **Search.** Online suggestions require consent. The search app skips suggestions for private windows and text it recognises as a URL. Change this in Settings → Search.

First-time setup and Settings → Device Information → Safety summarise these limitations.

## Known issues

- Playback uses software decoding. A 720p H.264 test dropped about half the frames on the phone. Recording uses a separate hardware encoder.
- USB disconnected twice shortly after Camera closed on 27 December. The problem didn't recur in 15 more camera cycles or the stress test. The cause remains unknown.
- Avoid running Android utilities such as `dumpsys` from the phone's `adb shell`. A crash can trigger a repeating crash reporter failure.
- Home groups can collapse, but users can't add, remove or rename them. Profiles created before 26 December may retain the previous layout.
- Clock and Calendar icons can appear late when Home restarts. An edge swipe can also move a horizontally scrolling row.
- Remote screenshots may omit translucent elements. Startup logs can include missing icon and media widget warnings without a visible failure.

## Remaining tests

The [1.0 checklist](1.0.md) tracks carrier calls and data, battery life, live email and calendar accounts, physical accessories and extended use. Additional gaps include contact import from a memory card, Bluetooth pairing initiated by another device and desktop touchscreen input. See [app test coverage](duyo.md) for details.

Earlier screenshots show the [first redesign](progress/2026-12-24-before-and-after.png), [Home and the tray](progress/2026-12-26-home-and-shade.png) and [app styling](progress/2026-12-26-feathers.png).
