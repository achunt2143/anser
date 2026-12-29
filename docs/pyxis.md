# Running Rhea on Pyxis

On 27–28 December 2026, a desktop prototype ran Rhea as the shell for [Pyxis](https://github.com/achunt2143/pyxis). Could a Linux program appear in Rhea's task view, accept input from its keyboard and share the clipboard with its web apps?

The prototype did all three in a desktop window. It used Evo, the Pyxis display server, and Echo, its service bus. The [cross-device proposal](one-system.md) covers the work involved in running the same stack on a phone.

![Pyxis apps on Home, Notes in Vela, GNOME Calculator and the task view](progress/2026-12-27-rhea-and-pyxis.png)

## Desktop results

**Windows.** GNOME Calculator and Text Editor opened between Rhea's system bars without desktop title bars. Their cards showed previews and supported switching and closing. Returning to an open window took about 0.3 seconds. Fullscreen windows left room for Home and the on-screen keyboard.

**Input.** The keyboard selected layouts for text, numbers, email and PIN fields. A button beside Home opened a key-by-key fallback for applications without text input support. Tests included GTK fields, Notes in Vela and an X11 terminal. Simulated touch covered taps, scrolling, long presses and gestures.

![Rhea keyboard in Notes and a terminal, with a notification above Calculator](progress/2026-12-27-keyboard-and-notices.png)

**System controls.** Notifications and volume indicators appeared over the active program. Power and volume keys stayed with Rhea. The display dimmed after inactivity and stayed awake during interaction. The volume test reached Echo, but the isolated session had no audio output.

**Clipboard.** Copy and paste worked in both directions between Rhea, GTK, X11 and Notes in Vela. A long press opened the selection menu, including in the search field.

![Copying a message into Text Editor, adjusting volume and entering fullscreen](progress/2026-12-28-copy-keys-fullscreen.png)

## Sharing the engine

Anser and Vela built from the same Firefox 153.8.0esr source tree during the experiment. This predates Anser's move to 153.9.0. The two patch sets applied without conflicts on the tested revision.

Pyxis web apps appeared on Home and opened at `pyxis://` addresses in Anser. Tasks launched in about 0.4 seconds and saved a task through Echo. Notes, Contacts and Files also opened. Files displayed sample data because the session had no signed-in user. A note written in a separate Vela window appeared when Notes reopened in Anser.

The memory comparison used Clock, Calendar, Messages, Music and Settings, counting shared memory once.

| Configuration | Baseline | Per additional app | Total for five apps |
| --- | --- | --- | --- |
| Shared Rhea runtime | 413 MB with Home | ~33 MB | 578 MB |
| Separate Vela instances | 538 MB with one app | ~365 MB | 2,001 MB |

Vela used fresh profiles with default settings. The difference favours a shared runtime on devices with limited memory. Apps can still run in separate content processes within that runtime.

## Reproducing the experiment

The full experiment requires Vela patches under `engine-esr153/vela/` that aren't distributed with Anser. It also requires Bubblewrap, the Pyxis `anser-shared` branch with Evo and Echo built, and a built copy of the Pyxis apps. See [the launcher](../run-with-pyxis.sh) for `PYXIS`, `PYXIS_BIN` and `PYXIS_APPS`.

With those dependencies and a fresh engine source directory, the build sequence is below. The fetch script skips existing trees. Patch compatibility with newer ESR revisions needs checking.

```sh
WITH_VELA=1 ./get-sources.sh engine-esr153
./build-esr153.sh
ENGINE_APP=vela ./build-esr153.sh
./run-with-pyxis.sh
# To include an external program on the next run
./run-with-pyxis.sh gnome-calculator
```

The launcher sets `RHEA_IS_SHELL=1` and starts Anser with `--name org.pyxis.bloom --kiosk`. Echo runs in an isolated environment. The nested setup limits the engine sandbox, so use it for development only.

## Integration points

| Component | Responsibility |
| --- | --- |
| `rhea_windows.js` | Window lifecycle, task previews, work area and overlay regions |
| `rhea_keyboard.js` | Field selection and text input through Evo |
| `rhea_device.js` | Device keys, volume and dimming |
| `AnserPageChild` | Text selection and clipboard commands |
| `RheaBus.sys.mjs` | Discovery of Pyxis web apps |
| `PyxisBridge` | Access to `window.pyxis` and Pyxis app permissions |

On the Pyxis side, `SetWorkArea` and `SetShellRegion` control window placement and overlays. `SetOnScreenKeyboard`, `TextFieldChanged` and `TypeText` connect the shell to Wayland clients. The interface excludes password and PIN contents. `SetDeviceKeys`, `UserActive` and `SetDim` handle hardware keys and inactivity. Echo reserves `org.anser.*` service registration for root.

## Open questions

- Test a physical touchscreen, a phone and separate operating-system users for each app.
- Add idle inhibition for video playback in external windows.
- Supply icons for external applications and list native Pyxis programs on Home.
- Address Vela's 500-pixel minimum browser width on narrow displays.
- Integrate phone services with Echo. Evo also needs a Halium output backend for the existing phone port.
