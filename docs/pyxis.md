# Rhea and Pyxis

[Pyxis](https://github.com/achunt2143/pyxis) is a desktop system with an engine of the
same base, Vela, and a display server of its own, Evo. Anser stays a system of its own.
This is what the two can share, as tried on a computer on 27 December 2026.
Where it may lead: [one-system.md](one-system.md).

![Pyxis's apps on Rhea's Home, Notes in Vela, GNOME's calculator, and the task view](progress/2026-12-27-rhea-and-pyxis.png)

## Tried

- **Rhea as the shell of Evo works.** Evo gives the whole screen to a trusted program with
  the ID of Pyxis's shell, and Rhea starts with that ID:
  `anser --name org.pyxis.bloom --kiosk`. Mouse, keys, the on-screen keyboard and
  the apps work.
- **Other programs are apps in Rhea.** GNOME's calculator or a text editor opens between
  Rhea's bars without a title bar, has its picture in the task view, and closes from its
  card or by itself. Home, the tray, the task view and the lock screen work over it. A tapped card brings
  the real window back in 0.3 seconds.
- **Rhea's keyboard types into other programs.** It comes when a text field is touched, has
  the layout for that field (numbers, e-mail, PIN), and suggests and corrects words there as
  in Rhea's own apps. A button beside Home brings it to programs that never speak of their
  text fields; those get single keys. Tried with GNOME's text editor, a small GTK program
  with every kind of field, Pyxis's Notes in Vela, and a terminal for X11.
- **Rhea's notices are above other programs:** notifications, the volume, low battery and
  the banner at the bottom. They can be touched there, and the program keeps its keyboard.
  The power button's menu and Rhea's questions put the program away until they are answered.

  ![Rhea's keyboard in Notes and in a terminal, a notification above GNOME's calculator](progress/2026-12-27-keyboard-and-notices.png)

- **Pyxis's apps are on Rhea's Home,** with their names and icons, as Pyxis's app host lists
  them. They run in Rhea's own engine from their `pyxis://` addresses. Tasks opened in 0.4
  seconds, took a task typed with Rhea's keyboard, and Echo wrote it into the app's folder.
  Notes, Contacts and Files open, too; Files only with its sample files, because the test
  has no signed-in user. Each takes about 29 MB there. Nothing in the apps was changed.
- **One source for both engines works.** Vela's 59 changed files and 24 new ones and
  Anser's patches go onto the same Firefox 153.8.0esr without a conflict. Anser's program
  and Vela are both built from it, and all of this was tried with them.
- **Vela runs next to Rhea.** Pyxis's Notes, started in a Vela of its own as Pyxis does it,
  is a card in Rhea with its name and icon. A note written there was there as well when
  Notes was opened in Rhea's engine: both ask the same Echo.
- **Rhea's apps should stay in one engine.** Five apps (Clock, Calendar, Messages, Music,
  Settings), memory with shared parts counted once:

  | | First | Each further app | All five |
  | --- | --- | --- | --- |
  | Inside Rhea | 413 MB with Home only | about 33 MB | 578 MB |
  | One Vela for each | 538 MB with one app | about 365 MB | 2001 MB |

  Vela had fresh profiles and only its general settings, so Pyxis itself may do somewhat
  better. The gap is far too large for that to matter on a phone with 3 GB.

## Try it

    ./run-with-pyxis.sh                      Rhea with Pyxis's apps on Home
    ./run-with-pyxis.sh gnome-calculator     and a program of the computer

It opens one window. Where it looks for Pyxis is in the script. Echo runs in a closed box,
so nothing on the computer changes. The engine needs Pyxis's changes as well:

    WITH_VELA=1 ./get-sources.sh engine-esr153
    ./build-esr153.sh                        Anser's program
    ENGINE_APP=vela ./build-esr153.sh        Vela, from the same source

## How it works

| Part | What it does |
| --- | --- |
| `rhea/apps/system/js/rhea_windows.js` | makes an app of every program with a window: asks Evo over Echo to show it, put it away, close it, and for its picture |
| the same file | tells Evo where a notice of Rhea's is, so that it is drawn above the program |
| `rhea/apps/system/js/rhea_keyboard.js` | gives Rhea's keyboard the text field of another program, and sends Evo what is typed |
| `RheaBus.sys.mjs` in the engine | puts the apps of Pyxis's app host on Home |
| `PyxisBridge` in the engine | from Pyxis, unchanged: `window.pyxis` for `pyxis://` pages, with Pyxis's own list of what each app may do |

All of it is off unless Rhea is started as the shell, with `RHEA_IS_SHELL=1`. The system
apps did not have to be rewritten.

Changes on Pyxis's side, on its branch `anser-shared`:

- **Echo:** `org.anser.*` names belong to the system, as `org.pyxis.*` do. Only root may
  register one or send its signals, and apps cannot call or hear one that no rule names.
  Before, any app could.
- **Evo:** a shell may ask that every window fills the space between its bars and has no
  title bar (`fill` in `SetWorkArea`). In a window on a desktop, Evo now draws other
  programs at full speed (it was one picture a second) and can take their pictures.
- **Evo, for a keyboard of the shell's:** `SetOnScreenKeyboard` turns it on, the signal
  `TextFieldChanged` tells about the text field in use, and `TypeText` types. Evo speaks the
  usual Wayland protocols with the program, so no program had to be changed. What is typed is
  never logged, and the text of a password or PIN field is never told. Only the shell can
  call these and hear the signal; apps are refused by Echo.
- **Evo, for notices:** `SetShellRegion` names the parts of the shell's window that are above
  the apps for now.
- **Evo no longer ends** when a program says something unknown about its text field. Before,
  any program could end the whole display server that way.

## Missing

- Copying and pasting between Rhea and other programs was not tried.
- The keyboard and the notices were tried with a mouse in a window, not yet with a finger
  on a touch screen.
- Volume and power keys go to the program in front, not to Rhea.
- Programs that are not Pyxis's have a plain gear as their icon.
- Vela as a browser is at least 500 pixels wide, wider than a phone's screen.
- A program that goes fullscreen covers Rhea's Home button.
- Rhea starts Pyxis's web apps itself. Pyxis's native programs are not on Home yet.
- Echo ran in a closed box with one user for all apps. With a user for each app, as on a
  real Pyxis, it was not tried.
- Echo has nothing for calls, texts, mobile data or Bluetooth. These stay with Anser's own
  services until they move to names of their own there, `org.anser.*`.

## Where it fits

| Device | |
| --- | --- |
| A computer, in a window | works, see above |
| A PC or tablet where Pyxis starts | should work: Rhea takes the place of the shell |
| A phone with drivers in the normal Linux kernel, such as the OnePlus 6 | the best phone to try |
| The Xperia XA2 with LuneOS's drivers | no: Evo needs the kernel's own display drivers (KMS). There, Anser stays under LuneOS's display server |
