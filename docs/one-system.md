# Sharing a platform across phones, tablets and desktops

Anser and Pyxis could share an engine, display server and service bus while keeping interfaces suited to each device. The [desktop prototype](pyxis.md) tested Rhea on Pyxis's display server in December 2026. Running that stack directly on a phone is still a proposal.

## Proposed architecture

| Layer | Shared infrastructure | Device-specific work |
| --- | --- | --- |
| Interface | App components and interaction patterns | Rhea on phones, Bloom on desktops |
| Runtime | Firefox ESR source and common patches | Anser and Vela front ends |
| Services | Echo message bus | Phone services under `org.anser.*` alongside `org.pyxis.*` |
| Display | Evo compositor | Output backends for desktop windows, Linux display drivers and Halium |

## Display support

Evo has a windowed backend (`winit.rs`) and a native Linux backend (`udev.rs`). A device with kernel modesetting is the simplest target for the first ARM64 test. The OnePlus 6 is a candidate. Verify GPU acceleration on each target, particularly on older devices where software rendering may limit performance.

The test image incorporates display components from LuneOS. To run Evo there, Smithay needs a Halium backend. The first experiment would use `libhybris-hwcomposerwindow` and `libhwc2` to present a frame. Subsequent tests would cover client buffers through `bind_wl_display`, touch input, display power and rotation. Android display interfaces vary by version, so each driver stack needs validation.

## Next steps

1. Reproduce the shared ESR build with the current Anser and Vela patches. The prototype already demonstrated keyboard input and notification overlays across application boundaries.
2. Investigate serving Rhea apps through `anser://` alongside `pyxis://`. Moving away from `http://*.localhost:8081` requires migrating data tied to the old origins.
3. Test Evo and Rhea on ARM64 with native Linux drivers.
4. Bring up the Halium backend in stages, starting with a solid colour, then a client window and finally Rhea.
5. Expose phone services through Echo with explicit access rules. The prototype reserves `org.anser.*` names for system services.
