# Rhea and Pyxis

[Pyxis](https://github.com/achunt2143/pyxis) is a desktop system with an engine of the
same base, Vela, and a display server of its own, Evo. Anser stays a system of its own.
This is what the two can share, as tried on a computer on 27 December 2026.

![Typing in Rhea, its Home, and a Vela window above it, all in Evo](progress/2026-12-27-rhea-in-evo.png)

## Tried

- **Rhea as the shell of Evo works.** Evo gives the whole screen to a trusted program with
  the ID of Pyxis's shell, and Rhea starts with that ID:
  `anser --name org.pyxis.bloom --kiosk`. Mouse, keys, the on-screen keyboard and
  the apps work. No change to Evo was needed for this.
- **Other programs run next to it,** as windows above Rhea.
- **One source for both engines is possible.** Vela's 59 changed files and 24 new ones and
  Anser's patches go onto the same Firefox 153.8.0esr without a conflict. They were not
  built together yet.
- **Rhea's apps should stay in one engine.** Five apps (Clock, Calendar, Messages, Music,
  Settings), memory with shared parts counted once:

  | | First | Each further app | All five |
  | --- | --- | --- | --- |
  | Inside Rhea | 413 MB with Home only | about 33 MB | 578 MB |
  | One Vela for each | 538 MB with one app | about 365 MB | 2001 MB |

  Vela had fresh profiles and only its general settings, so Pyxis itself may do somewhat
  better. The gap is far too large for that to matter on a phone with 3 GB.

## Missing

- Rhea does not know of windows that are not its own: no card in the task view, no way to
  them from Home. Evo reports windows over Pyxis's bus, Echo; Rhea would have to listen.
- Echo was not run: its services would have acted on the computer itself. It has nothing
  for calls, texts, mobile data or Bluetooth, so these stay with Anser's own services.
- In a window (`--winit`), Evo gives each program one picture a second, because it does not
  note there which windows can be seen. One call of `update_primary_scanout_output` before
  `post_repaint` in `winit.rs` repairs it. On a real screen it does this already.

## Where it fits

| Device | |
| --- | --- |
| A computer, in a window | works, see above |
| A PC or tablet where Pyxis starts | should work: Rhea takes the place of the shell |
| A phone with drivers in the normal Linux kernel, such as the OnePlus 6 | the best phone to try |
| The Xperia XA2 with LuneOS's drivers | no: Evo needs the kernel's own display drivers (KMS). There, Anser stays under LuneOS's display server |
