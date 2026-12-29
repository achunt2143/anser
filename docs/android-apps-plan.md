# Android app support with Waydroid

**Proposal · 27 December 2026.** Anser doesn't run Android apps today. This work is outside the [1.0 release](1.0.md).

The proposal is to run Android in a Waydroid container and give each app a place on Home, a card in the task view and access to the notification tray. Android would stay disabled until the user enables it in Settings.

## What the prototype needs to prove

The first question is whether Android can use the host GPU while Rhea stays responsive. The second is how much memory remains once both systems are running. These tests should come before changes to the shell.

The initial LuneOS inventory found Waydroid 1.6.3, LXC, binder devices and scripts for installation, app launch, freezing and microG. The Android guest image was absent. The proposed LineageOS 20 image would need roughly 950 MB for the download and 2 GB unpacked. The test installation had 4.2 GB free on `/userdata`.

The host and Android 13 guest use different driver stacks. Test `waydroid-luneos-hostgpu` with the target drivers, verify the renderer and measure scrolling with Rhea running. The presence of Waydroid packages alone says little about graphics performance.

## Window management

Rhea would keep the status bar and Home button visible, with a Back arrow beside Home while an Android app has focus. Android icons would appear in their own group. The first launch would show that Android is starting.

The preferred layout places the Android window behind Rhea. A transparent region in Rhea passes input to the app. Rhea can then draw the tray, keyboard and dialogs over it. Test both rendering cost and touch routing on the phone. If that fails, a foreground Android surface could move aside when the shell needs focus.

## Implementation order

1. Boot the guest, confirm GPU acceleration and measure memory use and input latency.
2. Identify a `waydroid.<package>` window, fit it between the system bars and verify touch input.
3. Add a service for listing, opening and closing apps. Connect Home, Back and task switching.
4. Add an installation prompt for APK files and a long-press uninstall action. Evaluate F-Droid as a store.
5. Route notifications and audio through Rhea. Define permissions for Downloads, the camera and the microphone.
6. Freeze idle apps and stop Android under memory pressure. Compare overnight battery drain with Android enabled and disabled.

## Resource and compatibility limits

Anser had about 1.7 GB free out of 2.7 GB on the test phone. A [desktop Waydroid report](https://forum.qubes-os.org/t/someone-knows-how-to-install-waydroid-on-qubesos/27017) estimated about 1 GB at idle. Actual phone usage still needs measurement. Start with one foreground Android app and a container memory limit. Check how much the existing 1.5 GB of compressed swap helps during suspension.

The first prototype would omit Google Play. Evaluate microG separately for apps that depend on Google services. Apps that enforce device integrity checks may refuse to run. Before distribution, review the guest image's patch level, shared resources and licensing of the LuneOS integration scripts.
