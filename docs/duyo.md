# Rhea's built-in apps

Rhea uses [Duyo](https://github.com/achunt2143/duyo), a TypeScript and React framework, for its built-in apps. The [Rhea component library](https://github.com/achunt2143/duyo-packs) provides headers, switches, lists, wheels and pickers. Apps share the same typography and layout, with a distinct colour for each family.

![Settings in Rhea](progress/2026-12-28-settings-in-duyo.png)

## What changed

As of 29 December 2026, [the app directory](../rhea/duyo/apps) contains 22 packages. A package can provide several screens or launchers. For example, Phone and Contacts share `communications` but appear separately in the task view.

| Area | Apps and features |
| --- | --- |
| Communication | Contacts, Phone, emergency dialler, Messages, E-Mail |
| Media | Camera, Gallery, Music, Video, FM Radio |
| Organisation | Clock, Calendar, Search, bookmarks |
| System | Settings, first-time setup, Bluetooth, wallpaper, ringtones, download picker |
| Network | Usage, emergency alerts, WAP Push |

The lock screen, status bar, notification tray, task view, Home and keyboard still use Gaia. E-Mail also retains Gaia's mail engine in a worker. The new interface handles messages and folders, while the worker requests sockets, storage and alarms through the app.

![Camera, Gallery and Music in a browser with sample media](progress/2026-12-28-media-in-duyo.png)

## Test coverage

**Phone and system apps.** Tests with a simulated modem covered incoming and outgoing calls, a second caller, conferencing, SMS and emergency alerts. Other checks covered alarms, timers, bookmarks, wallpapers, ringtones and setting, changing and removing a passcode. On ESR 153, all apps opened and an incoming simulated call paused music on the lock screen. See the [carrier test results](status.md#calls-sms-and-mobile-data) for physical SIM coverage.

**Camera and media.** Tests covered both cameras, volume-button capture, recording at different sizes and leaving Camera during a recording. Gallery displayed a rotated 12 MP photo upright, applied a sepia filter and saved the result. Other tests covered sharing a photo with Settings, rotating the display during playback, album art and tray controls.

The hardware encoder recorded 1080p video at about 29.5 fps on the rear camera. Changing resolution restarts the camera and took nearly three seconds. The recorder writes orientation metadata. Landscape capture still needs a physical test. [Recording and playback details](video.md)

**Search and setup.** Tests covered searching from Home and completing setup without a SIM. Search suggestions require consent and skip private windows and recognised addresses.

**E-Mail and Calendar.** Tests used simulated servers. Mail coverage included IMAP, POP3, account discovery and manual setup, HTML, attachments, drafts, replies, invalid recipients, search, background notifications and password failures. Calendar tests covered month, week and day views, recurring events, reminders and creating, editing and deleting synced events. Live accounts and Exchange ActiveSync remain unverified.

**Usage and WAP Push.** Browser tests used simulated data. Usage can display cumulative mobile and Wi-Fi totals, with a tray widget and background event handler. WAP Push parses service indications, service loading messages and provisioning XML. Live traffic counters and delivery from a carrier still need integration.

## Differences from Gaia

The migration removed controls that depended on missing services. These are the main user-visible differences.

| Area | Limitations in the beta |
| --- | --- |
| Settings | No screen reader, mono audio, colour filters, per-app permission editor, factory reset, USB storage mode or update UI. Several developer, network and account settings were removed. |
| Phone and Contacts | No second SIM, SIM contact transfer, SIM speed dial, number-field clipboard controls or in-call Bluetooth selector. Contacts supports vCard files. Online imports from Facebook, Gmail and Outlook were removed. |
| Messages | SMS only. No MMS, attachments or subjects. |
| Media | No NFC sharing or photo geotagging. Edited photos are limited to 12 MP. Video playback still uses the CPU. |
| Search and setup | No Marketplace results, preloaded sites, carrier-selected search engine, Firefox Accounts, newsletter, usage reporting or guided tour. |
| Calendar | No Google sign-in. Recurring events can be viewed but can't be created or edited. Sync includes the previous 30 days. |
| E-Mail | No Google or Microsoft web sign-in. Forwarding omits attachments and warns the user. Search covers locally stored mail. |
| Language | US English only. |

## Building and comparing apps

Run `./get-sources.sh packs` to fetch `@duyojs/rhea` into `src/duyo-packs`. The normal `./rhea/build.sh` build packages the Duyo apps in place of the corresponding Gaia apps. Without the pack, the script falls back to Gaia.

For a comparison build, run `GAIA_APPS="clock fm" node rhea/build/pack.mjs` from the repository root. Run the packer again without `GAIA_APPS` to restore the default selection.

The [developer guide](../rhea/duyo/README.md) covers individual builds, tests and shared code. The [component roadmap](https://github.com/achunt2143/duyo-packs/blob/main/docs/next-steps.md) tracks work on the design system.
