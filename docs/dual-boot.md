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

Whether the phone's start-up program follows these marks as expected is known only after a try. `fastboot set_active` is its own way to set them: compare the two before relying on `anser-slot`.

## Building

    phone/image/pull-base.sh       LuneOS's base from the phone, reading only
    phone/slot/build.sh            the slot switch, with its tests
    phone/image/build-image.py     out/phone/anser.img
    phone/image/make-boot.py       out/phone/anser-boot.img, from phone/backup/boot_b.img
    phone/image/push-image.sh      copies anser.img to the phone
    phone/image/push-image.sh try  and starts it once over USB, writing no slot

`phone/image/vm/` holds the scripts of the virtual phone (used from `phone/image/work/vm`, with QEMU, an ARM kernel and a made-up driver container next to them). It found three faults before anything reached the phone: `qbootctl`, a circle in the start order that left out a different service each time, and the display starting before the phone's settings were read.

## Order of the first tries

1. `push-image.sh try`: `fastboot boot` starts the image from the computer once. No slot is written; the next restart is LuneOS.
2. When that works: write `anser-boot.img` to `boot_b`, and choose it with `fastboot set_active b`.
3. When the marks match those `anser-slot` makes: `sh /userdata/anser/anser.sh own` in LuneOS starts Anser's system without a computer.

## Not connected yet in Anser's own system

Wi-Fi, mobile network, calls and messages, battery level, Bluetooth, sound, camera. USB debugging lets in only computers that were allowed on LuneOS's screen (`/userdata/anser/adb_keys`, a copy of LuneOS's list made by `push-image.sh` and `anser.sh own`); Anser itself cannot ask yet.

First start on the phone, 26 December 2026, with `fastboot boot`: the start-up image and the system came up as far as USB debugging, which then let nobody in, because the list was empty. That is what the copy of the list fixes; not tried on the phone yet.
