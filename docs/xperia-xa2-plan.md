# Anser on the Xperia XA2

The plan from before the first build, 26 December 2026. Since then Anser runs on the phone inside LuneOS ([status](status.md)), and its own system for the second slot is built ([dual boot](dual-boot.md)).

## In short

- **LuneOS already starts on the XA2.** Support was added in October, and an update was proposed two days ago. Its authors tested it on two models, H4113 and H3123.
- **Dual boot looks possible.** The phone has two start-up slots, so LuneOS can take one and Anser the other.
- **The biggest unknown is the picture:** whether Anser's engine can draw through Sony's graphics driver. That gets tested first.

## What already works on the phone, under LuneOS

| Part | Reported state |
|---|---|
| Screen, touch, keys, sound | works |
| Wi-Fi, Bluetooth | works |
| Camera, sensors, vibration | works |
| Modem | starts; calls, SMS and data not tried (no SIM was in the phone) |
| GPS, fingerprint | partly |
| Memory | the October version ran out after 30 minutes to 2.5 hours; the camera app is suspected |

Anser would use the same base: the Linux kernel, the drivers and the small Android part that runs them. It does not need its own Sony drivers.

## How dual boot would work

| | Slot A | Slot B |
|---|---|---|
| Start-up image (`boot`) | LuneOS | Anser |
| Drivers (`vendor`) | LineageOS 24 | LineageOS 24, same version |
| System file on the shared 20 GB storage | `rootfs.img` | `anser.img` |

- Both systems share one storage area and one copy of the Android part.
- The start-up script looks for a file called `rootfs.img`. Anser's copy gets a small change to look for `anser.img`.
- You would switch from the computer with one `fastboot` command at first. A "Restart into LuneOS" button can come later.
- LuneOS's installer writes both slots, so LuneOS goes on first and Anser second.

Still to check on the phone: that Sony's bootloader accepts switching slots by command, and that it doesn't fall back to the other slot after a few starts. It may do that if a system never reports a successful start.

## Where it stood on 26 December 2026

All five steps are done since; the state is in [status.md](status.md).

Step 1 is done. Step 2 was not needed: the phone already ran LuneOS. Step 3, the
go/no-go point, is passed in a simpler way than planned: Anser runs inside LuneOS
as an ordinary window, drawn by the graphics chip, and takes touch. Next is step 4
(slot B) or step 5 (hardware). Details: [status.md](status.md).

## Steps

1. **Build the engine for the phone's processor** (64-bit ARM), on the computer. The engine's source already has settings for ARM Linux phones. Done when the engine and its background service start in an ARM emulator.
2. **Put LuneOS on the phone.** Try its test image first; that one runs from memory and changes nothing on the phone. Done when LuneOS works and the old start-up image is saved on the computer.
3. **Run Anser inside LuneOS.** Copy it over USB and start it in place of LuneOS's own interface, through a small full-screen display program. Done when Rhea's Home is on the phone's screen and touch works. **This is the go/no-go point.**
4. **Make Anser its own system** in slot B. Done when both systems start and you can switch between them.
5. **Connect the hardware to Rhea,** in this order: Wi-Fi, brightness and battery, sound, Bluetooth, camera, then calls and SMS.

After step 4 you would have a phone that starts Rhea and runs its apps. Without step 5 the Wi-Fi switch does nothing and there are no calls.

## Risks

- **Graphics.** The engine has to draw through Android's driver by way of a translation layer (libhybris). Sailfish's browser, built on the same engine family, does this on Sony phones, with many patches. If it fails, the processor can draw instead, but on this phone that would be slow.
- **Memory.** The phone has 3 GB, and the memory problem above is not solved yet.
- **Security.** The engine is from early 2024 and runs without its sandbox. Use it as a test phone, not with your main accounts.

## What the phone needs first

- An unlocked bootloader. Unlocking erases the phone. Not every XA2 allows it: dial `*#*#7378423#*#*`, then Service info > Configuration, and look for "Bootloader unlock allowed: Yes".
- LineageOS 24, which itself needs Sony's last Android 9 firmware, with the same version in both slots.
- Everything on it saved elsewhere: installing LuneOS erases the phone's storage.

## Way back

Put the saved LineageOS start-up image back in both slots and erase the storage. LineageOS then starts as new.

## Sources

- [LuneOS for the XA2: first version and test results](https://github.com/shr-distribution/meta-smartphone/pull/202)
- [Update for the December LineageOS, tested on an H3123](https://github.com/shr-distribution/meta-smartphone/pull/208)
- [Test release for the XA2, 28 October](https://github.com/GabrielCaVI/luneos-porting-mcp/releases/tag/pioneer-20261028-pre1)
- [Porting notes for the XA2](https://github.com/webOS-ports/luneos-porting-mcp/pull/4)
- [LineageOS for the XA2](https://wiki.lineageos.org/devices/pioneer/)
- [Sailfish's engine patches](https://github.com/sailfishos/gecko-dev)
