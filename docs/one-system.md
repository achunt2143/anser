# One system for phones, tablets and computers

The aim, as Andrew put it on 27 December 2026: Pyxis and Anser grow together. The same
display server and the same interface run on phones with Android's drivers (Halium, the
phones LuneOS runs on) and on plain Linux (computers, tablets, phones such as the
PinePhone). Other devices may follow much later. First comes the proof that the two can share: [pyxis.md](pyxis.md).

## The layers

| Layer | Shared by all | Differs by device |
| --- | --- | --- |
| Interface | the apps, the look | Rhea on a phone, Pyxis's Bloom on a computer |
| Engine | one source on Firefox ESR | front end: `anser` or `vela` |
| Services | Echo: Pyxis's services as `org.pyxis.*`, the phone's (calls, texts, data, Bluetooth) next to them as `org.anser.*` | what the device has |
| Display server | Evo | **one output part for each kind of driver** |
| Base | | plain Linux, or Linux on Halium |

Only Evo's output part has to know which kind of device it is. Today it has one for the
kernel's display drivers (`udev.rs`) and one for a window (`winit.rs`).

## Plain Linux

Evo has what it needs. What counts is the graphics chip, because Firefox draws with
OpenGL ES 3 (its shaders are written for it) and otherwise with the processor:

| Device | Drawing |
| --- | --- |
| PC, Galaxy Book2, OnePlus 6 | by the graphics chip |
| PinePhone Pro | by the graphics chip; to be tried |
| PinePhone (the first) | by the processor: its Mali-400 only knows OpenGL ES 2, and that will not change. Rhea can start there, but do not expect it to be smooth |

## Halium

Evo needs a third output part. Nobody seems to have written one for Smithay, the library
under Evo; there are such parts for wlroots (Droidian) to learn from. It looks like a
job with clear edges:

| Needed | State |
| --- | --- |
| A surface to draw on, and showing it | `libhybris-hwcomposerwindow` and `libhwc2` do this. Both are on the Xperia already, LuneOS uses them |
| Pictures from the programs | Smithay can take them the way Halium programs hand them over (`bind_wl_display`) |
| Touch | the kernel's input devices, as on any Linux |
| Screen on and off, turning | to write |
| Android 9 and later phones | each version of Android's display part differs a little; one phone first |

It would also free Anser from LuneOS's display server, which it needs on the Xperia today.

## Order

1. One engine source, both programs built from it, and Rhea, Evo, Echo and Pyxis's apps
   working together on a computer. State: [pyxis.md](pyxis.md).
2. The on-screen keyboard for programs outside Rhea's engine, and Rhea's notices above
   them. Done on 27 December 2026.
3. `anser://` addresses for Rhea's own apps, served by the same handler as `pyxis://`. They
   replace `http://*.localhost:8081`, so the apps no longer need a service that answers
   on a port. Stored data has to move along with the addresses.
4. Evo and Rhea on a device with plain Linux drivers, once Pyxis starts on 64-bit ARM.
5. Evo on Halium: first a coloured screen on the Xperia, then a window, then Rhea.
6. Anser's phone parts as services of Echo, under names of their own (`org.anser.*`). Echo
   protects these names on Pyxis's branch `anser-shared`: only root may register one.
