# Optional dual boot with LuneOS

Anser can run as the only operating system on a phone. On the Sony Xperia XA2 (H3113, `pioneer`) used for development, LuneOS stayed installed as a recovery option. The scripts below reproduce that specific setup. The layout and recovery commands assume LuneOS in slot A and Anser in slot B. The image deployment script checks the device codename. The slot utility modifies the partition table.

> [!WARNING]
> Back up the phone and its original boot images before working with slots. The scripts depend on device-specific files outside Git and don't automate a first installation. Using the wrong images or layout can leave the phone unable to boot.

## Storage layout

| Component | LuneOS (slot A) | Anser (slot B) |
| --- | --- | --- |
| Boot partition | `boot_a` | `boot_b` with the LuneOS kernel and modified boot scripts |
| System image | `/userdata/rootfs.img` | `/userdata/anser.img` |
| Data directories | `luneos-data`, `android-data`, `cache` | `anser-data`, `anser-android`, `anser-cache` |
| Android driver image | `/userdata/android-rootfs.img` | Same read-only image |

For this port, the image builder copies selected components from the LuneOS installation, including systemd, the Android driver container and display services. Anser boots its own image and starts Rhea directly. The engine, apps and profile live under `/userdata/anser`, so they also work when Anser runs as a window in LuneOS.

## Boot and recovery

The LuneOS launcher selects slot B for one boot. Early in startup, Anser tries to mark slot A active again. The `anser-way-back` service repeats the attempt. A normal restart returns to LuneOS. An early boot failure can interrupt that sequence.

If the display stays dark for more than two minutes, hold the power button until the phone vibrates. If LuneOS still doesn't start, power off, hold Volume Up and connect USB. On this device the blue light indicates fastboot mode. With LuneOS confirmed in slot A, use the following recovery commands.

```sh
fastboot set_active a
fastboot reboot
```

LuneOS's `qbootctl -s` failed because this layout lacks `dtbo_a`. [anser-slot](../phone/slot/anser-slot.c) checks both partition table copies and updates the slot flags and partition types. Tests on saved tables verified that switching from A to B and back restored the original bytes. The bootloader also completed a round trip on 26 December 2026.

## Build inputs

Start with the [desktop toolchain and app build](../README.md#try-it-on-linux). Reproducing this dual-boot build also requires ADB, fastboot, an ARM64 sysroot, the Rust `aarch64-unknown-linux-gnu` target for 1.75.0 and a running LuneOS installation with USB debugging.

The following inputs must come from the device or the porting workspace.

- `phone/backup/boot_b.img` and its extracted ramdisk in `phone/backup/rd/` for `make-boot.py`
- `phone/image/work/vm/gpt-head.bin` and `gpt-tail.bin` for the slot tests
- A working installation under `/userdata/anser` for `phone/push.sh`, including the existing `run/profile` directory

### Build on the host

Run from the repository root with the phone in LuneOS. Inspect each step before proceeding. The base extraction uses a temporary bind mount on the device.

```sh
phone/make-sysroot.sh
rustup target add --toolchain 1.75.0 aarch64-unknown-linux-gnu
phone/build-engine.sh
phone/build-daemon.sh
phone/image/pull-base.sh
phone/slot/build.sh
phone/make-kit.sh
python3 phone/image/build-image.py
python3 phone/image/make-boot.py
```

The outputs are the application kit in `out/phone/anser/`, the system image `anser.img` and the boot image `anser-boot.img` under `out/phone/`.

### Update an existing installation

- `phone/push.sh` replaces the engine, libraries and packaged apps after checking the transferred files. It runs under LuneOS or Anser. Use `phone/push.sh keep` to retain the previous engine and a profile copy if no previous backup exists.
- `phone/image/push-image.sh` updates the system image and supporting files from LuneOS. Adding `try` boots the host's boot image once via fastboot. This still writes files to `/userdata`.
- Neither command flashes `boot_b`. The original port installed and verified that partition separately. The launcher checks its contents against `anser-boot.img`, so changing the boot image requires a matching partition update.

For incremental development, `phone/dev.sh clock` updates Clock on a running Anser system. Set `ANSER_RHEA` to package apps from a different Rhea checkout.

To restore a saved engine and profile, stop `anser-screen` and `anser`, move the current `engine` and `run/profile` aside under `/userdata/anser`, restore `engine-old` and `run/profile-old` to the original names, then restart the services. Keep the displaced profile if you need newer data.

## Launch from LuneOS

Run `phone/luneos-app/install.sh` over USB to install the launcher. Open **Anser** and tap **Restart into Anser**. The test device took about a minute to reach the lock screen. The equivalent root command on the phone is `sh /userdata/anser/anser.sh own`.

The launcher checks the system image, boot partition and active slot before switching. It also copies LuneOS's authorised ADB keys and records the clock offset and time zone. Use `phone/luneos-app/install.sh remove` to remove the launcher. This leaves the phone images and profile in place.

## Services and diagnostics

| Service | Responsibility |
| --- | --- |
| `anser-screen`, `anser-daemon`, `anser` | Display, app server and Rhea runtime |
| `anser-devices` | Hardware operations over a local socket, with modules under `/usr/libexec/anser.d` |
| `ofono` | SIM, calls, SMS and data, including the QTI modem plugin |
| `dummy_netd` | Supplies the interface Android's `netmgrd` expects before establishing mobile data |
| `luneos-clatd` | IPv4 connectivity on IPv6-only mobile networks |
| `anser-camera.socket`, `anser-camera@.service` | On-demand camera capture through GStreamer |
| `anser-memory` | Releases memory by closing background processes under pressure |

Run [parts.py](../phone/tests/parts.py) on the phone to check hardware service responses. The suspend module arms a wake timer for the next alarm. USB activity and wake locks can prevent suspend. For debugging, set `"sleep": false` in `/userdata/anser/devices.json` and restart Anser.

[The simulated modem](../phone/tests/fake_modem.py) can replace oFono during isolated tests. It accepts commands such as `ring 5550100` and `text 5550100 Hello`. On the host, `python3 phone/tests/access_point.py` tests APN selection on a private D-Bus session. Automatic selection uses the provider database. A manual choice applies to the current SIM.

[The radio diagnostic](../phone/tests/radio_data.py) bypasses oFono and can consume mobile data. Status `4100` indicates a local failure before the request reaches the network. Check `netmgrd`, its socket and `dummy_netd` first.
