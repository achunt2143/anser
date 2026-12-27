# Android apps in Anser: a plan

27 December 2026. Not started. Checked on the Xperia XA2: what is already there. Not checked: whether Android draws with the graphics chip on this phone, which step 1 answers.

## In short

Use **Waydroid**: a real Android in a container, sharing Anser's kernel. Each Android app gets a window of its own, and Rhea treats it like any other app: an icon on Home, a card in the app switcher, notifications in the tray. Nearly everything below Rhea already exists in the LuneOS base that Anser's system is made of. The work is in Rhea and in the display program.

Android stays **off until someone turns it on** in Settings, and takes no memory until then.

## What is already there

| Part | On the phone today |
| --- | --- |
| Kernel | everything needed is built in, including Waydroid's own binder devices |
| Waydroid | 1.6.3, with LXC |
| Android itself | not installed. LineageOS 20 (Android 13): about 950 MB to download, 2 GB unpacked |
| LuneOS's services for it | download, start, quick app launch, freezing when idle, microG |
| Room | 4.2 GB free on `/userdata`. Enough, but not for much more |
| Memory | 2.7 GB, of which about 1.7 GB is free with Anser running |

LuneOS's scripts are GPL-3.0. Anser can start them as separate programs and pass on their source; their code does not go into Rhea.

## How it looks

- **An Android app fills the space between the status bar and the Home button.** Both stay Rhea's. The tray slides over Android apps as over any other.
- **Back:** Android needs it and Firefox OS has no such button. While an Android app is in front, a thin arrow appears left of the round Home button.
- **Icons:** Android's own, in Rhea's round frame, in a group "Android" on Home.
- **Opening the first app** takes a while, since Android has to start. A splash in the app's colour says so.

## How the windows fit together

Today the display program shows one window, Anser's. The Android window goes **below** it, and Anser leaves a clear hole where the app is. Touches in the hole go to Android; everything Rhea draws, such as the tray, keyboard or a dialog, lies on top without special cases.

The engine has the two pieces this needs, a see-through window and a region that takes no touches, but they have not been used this way on the phone. If the hole costs too much speed, the fallback is the Android window **on top**, moved aside whenever Rhea needs the screen. That is simpler and looks worse.

## Steps

1. **Does it run, and how fast?** Start Android in Anser's system, without Rhea.
   *The one real risk.* This phone's drivers are from Android 17 and Waydroid's Android is 13. LuneOS has a tool that bridges such a gap (`waydroid-luneos-hostgpu`), used so far with Android 16 drivers on another phone. Without it Android draws with the processor, too slowly on this one.
   **Go on if** an app scrolls smoothly and Anser stays quick next to it.
2. **A window.** The display program knows Android's windows by name (`waydroid.<package>`) and puts them behind Anser's. **Done when** one app opens between the bars and takes touches.
3. **An app like the others.** Rhea lists Android's apps, opens and closes them, and shows them in the app switcher; Home and Back work. A small service, like `anser-devices`, passes the messages.
4. **Installing.** Tapping an `.apk` in Browser or on the memory card asks, then installs. Long press on Home removes. F-Droid is offered as the store.
5. **Belonging.** Notifications in Rhea's tray, sound with Rhea's volumes, a shared Downloads folder, Rhea's Wi-Fi, camera and microphone after asking.
6. **At rest.** Android is frozen when none of its apps is in front, and stopped when memory runs short. **Done when** a night with the screen off costs no more battery than without Android.

## Memory

This decides whether it is pleasant on the XA2. [One user](https://forum.qubes-os.org/t/someone-knows-how-to-install-waydroid-on-qubesos/27017) reports about 1 GB for a Waydroid system with no app open, on a computer; not measured here. That leaves little for the app itself.

- One Android app at a time, and a limit on the container's memory, so Android closes its own apps before Anser suffers.
- Frozen, its memory can be packed away in the compressed swap the phone already has (1.5 GB).
- The Pixel 6a would have far more room. Android apps may end up as a feature for phones with 4 GB or more.

## What it won't do

- **Banking and payment apps, and others that check the device,** will often refuse to run.
- **Google Play** is left out at first. It takes more memory and needs the device registered with Google. microG is the lighter choice for apps that only need Google's notifications or maps; LuneOS's script for it can be used.
- **Security:** Android 13 with the updates Waydroid's image carries, no newer. Its apps can reach only what is shared with the container.

## Before step 1

- **The Android image**, 950 MB, downloaded over Wi-Fi on the phone or on the computer and copied over USB.
- **Connecting calls and messages comes first**, if a SIM card is at hand: a phone needs those more.
