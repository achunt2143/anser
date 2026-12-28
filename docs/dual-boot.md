# Anser next to LuneOS on the Xperia XA2

The phone has two start-up slots. **Slot A stays LuneOS and is never written.** Slot B gets Anser's own system.

| | LuneOS (slot A) | Anser (slot B) |
|---|---|---|
| Start-up image | `boot_a` | `boot_b`: the same kernel, a changed start-up script |
| System | `/userdata/rootfs.img` | `/userdata/anser.img` |
| Its data | `luneos-data`, `android-data`, `cache` | `anser-data`, `anser-android`, `anser-cache` |
| Android's drivers | `/userdata/android-rootfs.img`, read only | the same file |
| Anser itself | `/userdata/anser` | the same folder, so settings and apps are shared |

`anser.img` is LuneOS's base (systemd, the driver container, the display program) without LuneOS's interface and services.

## Way back

Anser's system is chosen for **one start only**. The first thing its start-up script does, before it opens any storage, is make LuneOS the next system again. A service tries a second time later. So any restart leads to LuneOS, also after a crash or an empty battery.

If the phone hangs before that point (dark for more than two minutes): hold the power button until it vibrates. If it still doesn't come back to LuneOS, turn it off, hold volume up and plug it into the computer (blue light), then:

    fastboot set_active a
    fastboot reboot

To remove Anser completely: delete `anser*` in `/userdata` and write `phone/backup/boot_b.img` back to `boot_b`.

## Why not qbootctl

LuneOS carries `qbootctl` to choose a slot. On this phone `qbootctl -s` always fails with "Couldn't find required partition dtbo_a": the XA2 has no such partition. `phone/slot/anser-slot.c` does it instead. It changes the "active" marks and the types of each pair in the partition table, nothing else; a then b then a gives the first table byte for byte. It refuses if either copy of the table is damaged. `phone/slot/build.sh` tries it on copies of the phone's table.

The phone's start-up program follows these marks: tried on the phone on 26 December 2026, from slot A to B and back. It counts a try on `boot_b` (`3b` becomes `7b`) and otherwise leaves the table alone. LuneOS's types and marks come back as they were.

## Building

    phone/image/pull-base.sh       LuneOS's base from the phone, reading only
    phone/slot/build.sh            the slot switch, with its tests
    phone/image/build-image.py     out/phone/anser.img
    phone/image/make-boot.py       out/phone/anser-boot.img, from phone/backup/boot_b.img
    phone/image/push-image.sh      copies anser.img to the phone
    phone/image/push-image.sh try  and starts it once over USB, writing no slot

`phone/image/vm/` holds the scripts of the virtual phone (used from `phone/image/work/vm`, with QEMU, an ARM kernel and a made-up driver container next to them). It found three faults before anything reached the phone: `qbootctl`, a circle in the start order that left out a different service each time, and the display starting before the phone's settings were read.

## Start it

In LuneOS: tap the **Anser** icon, then "Restart into Anser". If Anser can't be started, the app says why and nothing is changed.

The app is in `phone/luneos-app`: a page in LuneOS's own look and a small service that calls `anser.sh`. LuneOS's installer puts it with the
apps one installs oneself, so LuneOS's system stays as it is, and it can be removed like any other app. With LuneOS running and the phone on USB:

    phone/luneos-app/install.sh          # or: install.sh remove

Without the app, as root:

    sh /userdata/anser/anser.sh own

The phone restarts into Anser, about a minute to the lock screen. The next restart, from Anser's power menu or otherwise, is LuneOS again. Before it changes the slot, the command checks that `boot_b` holds Anser's start-up image, whole; takes LuneOS's list of computers allowed over USB along; and notes what the phone's clock is behind by, because that clock only counts from 1970.

`boot_b` was written with `dd` from LuneOS, and read back. Its old content, the same as `boot_a`, is in `phone/backup/boot_b.img`.

## After a change

- **The engine:** `phone/build-engine.sh` builds Firefox ESR 153 for the phone (about half an hour the first time).
- **Anser itself:** `phone/make-kit.sh`, then `phone/push.sh`, from LuneOS or while Anser runs. The new kit is checked before it takes the old one's place. `phone/push.sh keep` keeps the old engine as `engine-old` and a copy of the profile as `run/profile-old`.
- **Its system:** `phone/image/build-image.py`, then `phone/image/push-image.sh`, only from LuneOS.

Then `anser.sh own`, and `phone/tests/parts.py` to check the parts. While working on it, `phone/dev.sh [app…] [engine]` sends only what changed to a phone that runs Anser, and starts it with remote control.

`ANSER_RHEA=<folder>` packs the apps from another copy of `rhea/`. Whatever is packed replaces the apps on the phone.

To go back to the kept engine, as root on the phone: stop `anser-screen` and `anser`, move `engine` and `run/profile` in `/userdata/anser` aside, give `engine-old` and `run/profile-old` their names, and start both again. What was changed on the phone since then is in the profile moved aside.

## What Anser's system adds to LuneOS's base

| Service | What it does |
|---|---|
| `anser-screen`, `anser-daemon`, `anser` | the display, the background service, Anser |
| `anser-devices` | everything of the phone that Anser itself has no rights over: battery, Wi-Fi (connman), sound (PulseAudio), vibration, clock. The rest has one file each in `/usr/libexec/anser.d`: calls, texts and data (ofono), Bluetooth (bluez), sensors, GPS, camera light and focus, FM radio, headset button, fingerprint reader, hotspot, NFC (nfcd), sleep. Only Anser's user may open its socket, and it does only what its `op_…` functions say |
| `ofono` | the modem; LuneOS's own, with its part for calls over LTE (`extPlugin = qti`) |
| `dummy_netd` | LuneOS's own. The radio's data manager (`netmgrd`) waits for Android's `netd` before it does anything; this stands in for it. **Without it there is no mobile data**: the radio answers every request with status 4100 and never asks the network |
| `luneos-clatd` | LuneOS's own: old addresses (IPv4) on mobile networks that only have new ones |
| `anser-camera.socket`, `anser-cameras` | pictures from the cameras, through GStreamer's `droidcamsrc`; runs only while a camera is open |
| `anser-way-back` | makes LuneOS the next system |

## Sleep

While the screen is off and nothing is going on, the phone stands still (`anser.d/sleep.py`). It stays awake during calls, radio, hotspot, file transfers, for apps that ask for it, and always while it is plugged into a computer. The next alarm is known to the clock chip and wakes it. If sleep ever makes trouble, turn it off in `/userdata/anser/devices.json` with `"sleep": false` and start Anser again.

## The modem without a SIM card

`phone/tests/fake_modem.py` takes ofono's place on the phone and plays card, network and callers: stop `ofono`, start the script, and type `ring 5550100` or `text 5550100 Hello`. `phone/tests/access_point.py` tries on the computer which access point mobile data gets.

`phone/tests/radio_data.py` asks the radio for a data connection by hand, also without a card. Its answer tells where a fault is: `4100` comes from the phone itself, anything else from the modem or the network.

## The access point

ofono finds the one that fits the card (`/usr/share/mobile-broadband-provider-info`). In Settings that is "Automatic". One that somebody picks there goes to ofono in its place, for this card only.
