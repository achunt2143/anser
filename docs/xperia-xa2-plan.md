# First phone port

**Historical notes · 26 December 2026.** The Sony Xperia XA2 was the development device for the first port. For the current configuration, see [dual boot](dual-boot.md) and the [hardware test report](status.md#phone-hardware).

## Why start with LuneOS?

LuneOS already ran on the development phone. Its kernel, Android driver container and libhybris integration let the project test Rhea on hardware before building a separate system image.

The original LuneOS reports covered the H4113 and H3123 variants. They described working display, touch, buttons, audio, Wi-Fi, Bluetooth, camera, sensors and vibration. GPS and fingerprint support were partial, and the modem tests didn't include a SIM. An early build also experienced memory exhaustion after 30 minutes to 2.5 hours. Those observations came from LuneOS testing. Anser's own results cover the H3113.

## What the first build established

The main uncertainty was graphics. Could Gecko draw through the Android driver stack quickly enough for a touch interface? The first test ran Anser as a window inside LuneOS. Home rendered with GPU acceleration and responded to touch. That made it practical to continue with a separate boot image.

The port then progressed through three stages.

1. Cross-compile the engine and api-daemon for ARM64 and package the runtime with Rhea.
2. Use the second boot slot and a separate `anser.img` on shared storage. Retain LuneOS in slot A for recovery and reuse its Android driver image.
3. Connect hardware services to Rhea, starting with Wi-Fi, brightness, battery and audio, then Bluetooth, cameras and the modem.

The initial plan assumed a computer would select the boot slot. The implemented launcher selects Anser from LuneOS for one boot. Early startup then restores LuneOS as the default. The [boot notes](dual-boot.md#boot-and-recovery) explain why the port needed a custom slot utility.

The original prototype used Gecko 123. Anser moved to Firefox ESR 153 before the beta. The [architecture notes](plan.md) cover that transition.

## Sources

- [LuneOS for the XA2: first version and test results](https://github.com/shr-distribution/meta-smartphone/pull/202)
- [Update for the December LineageOS, tested on an H3123](https://github.com/shr-distribution/meta-smartphone/pull/208)
- [Test release for the XA2, 28 October](https://github.com/GabrielCaVI/luneos-porting-mcp/releases/tag/pioneer-20261028-pre1)
- [Porting notes for the XA2](https://github.com/webOS-ports/luneos-porting-mcp/pull/4)
- [LineageOS for the XA2](https://wiki.lineageos.org/devices/pioneer/)
- [Sailfish's engine patches](https://github.com/sailfishos/gecko-dev)
