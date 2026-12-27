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

In LuneOS, as root:

    sh /userdata/anser/anser.sh own

The phone restarts into Anser, about 45 seconds to the lock screen. The next restart, from Anser's power menu or otherwise, is LuneOS again. Before it changes the slot, the command checks that `boot_b` holds Anser's start-up image, whole; takes LuneOS's list of computers allowed over USB along; and notes what the phone's clock is behind by, because that clock only counts from 1970.

`boot_b` was written with `dd` from LuneOS, and read back. Its old content, the same as `boot_a`, is in `phone/backup/boot_b.img`.

## After a change

`phone/make-kit.sh` and `phone/push.sh` for Anser itself, `phone/image/build-image.py` and `phone/image/push-image.sh` for its system. Both want the phone in LuneOS. Then `anser.sh own`, and `phone/tests/parts.py` to check the parts.

## What Anser's system adds to LuneOS's base

| Service | What it does |
|---|---|
| `anser-screen`, `anser-daemon`, `anser` | the display, the background service, Anser |
| `anser-devices` | battery, Wi-Fi (through connman), volume and headphones (PulseAudio), vibration, clock, time zone. Only Anser's user may open its socket, and it does only what its `op_…` functions say |
| `anser-camera.socket`, `anser-cameras` | pictures from the cameras, through GStreamer's `droidcamsrc`; runs only while a camera is open |
| `anser-way-back` | makes LuneOS the next system |

LuneOS's modem service (`ofono`) is in the image but not started, since nothing in Rhea uses it yet: `systemctl start ofono`.
