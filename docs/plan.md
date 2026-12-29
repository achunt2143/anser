# Anser architecture

How much of the Firefox OS interface could still run on a current browser engine?

The first prototype used a Gecko fork that could host Gaia's system app. The beta runs on Firefox ESR 153 with a small application of its own. That change lets the project update Gecko independently of the old Firefox OS runtime.

## How the pieces fit together

| Layer | Role |
| --- | --- |
| Rhea | Gaia 2.6 provides the shell, Home and keyboard. Duyo provides the framework for the new apps. |
| Gecko | The `anser/` application in the patched Firefox tree hosts Rhea and integrates browser features with the shell. |
| Compatibility layer | Scripts in `rhea/compat/` expose APIs that Gaia and the new apps expect. |
| api-daemon | Capyloon's Rust service serves the apps and provides services such as settings and contacts. |
| Phone system | Anser boots its own system image. Device services connect Rhea to the hardware. |

The first phone image reused kernel, display and driver components from LuneOS and Halium. Anser can run on its own. The [dual-boot setup](dual-boot.md) kept a separate LuneOS installation available for recovery during development.

For example, Camera requests a recording through the compatibility layer. On the phone, a service passes frames to the hardware encoder and saves an MP4. On the desktop, the same app uses MediaRecorder. The [video notes](video.md) trace both paths.

## From Gaia to Rhea

Gaia 2.6 retained the apps and shell that made Firefox OS recognisable. It also depended heavily on device APIs that Firefox no longer exposes. An early inventory counted roughly 1,090 references across 35 APIs. Settings alone accounted for about 320.

The prototype loaded a compatibility script before each app. That kept the shell running while individual apps moved to TypeScript and React. Today they share a [small app library](../rhea/duyo/README.md) for settings, storage, contacts and communication between apps. The [migration notes](duyo.md) describe the remaining Gaia dependencies.

The names reflect that history. Rhea is Gaia's daughter in Greek mythology. Anser is a star in Vulpecula, the Little Fox. The system uses the `org.anser.*` namespace.

## Moving to Firefox ESR

The first build used gecko-b2g 123, a continuation of Mozilla's phone engine by KaiOS and Capyloon. It supported Gaia's model of a system app hosting other apps. Keeping that fork would have left the project responsible for bringing an older engine up to date.

On 27 December 2026, Rhea started on Firefox ESR 153. Anser's patches add the host application alongside Firefox's `browser/` directory. They connect the keyboard, pickers, permission prompts, notifications, downloads, fullscreen controls and task previews to the shell.

The phone build followed on 28 December. On 29 December, ESR became the default and the old build scripts and patches were removed. The earlier implementation remains in Git history and the [gecko-b2g archive](https://github.com/achunt2143/gecko-b2g).

## Maintaining the build

[The source script](../get-sources.sh) verifies the Firefox source archive, checks out pinned commits of api-daemon and duyo-packs, and applies patches from `engine-esr153/patches/` and `service/patches/`. Existing source directories are skipped. Updating the pinned version alone won't refresh a local checkout.

The [Pyxis prototype](pyxis.md) showed that Anser and Vela could build from the same ESR source tree. A shared patch set could reduce the work of adopting security updates. The [cross-device proposal](one-system.md) describes what else the two systems could share.

For current priorities, see the [1.0 checklist](1.0.md) and [test report](status.md).
