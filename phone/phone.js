// A phone's screen: about 420 dots per inch, 360 x 640 for the apps.
user_pref("layout.css.devPixelsPerPx", "3.0");
// Draw with the graphics chip: half the processor load of drawing without it
// (gfx.webrender.software), and about 110 MB less memory.
user_pref("gfx.webrender.all", true);
user_pref("gfx.webrender.software", false);
// There is no DRM device.
user_pref("widget.dmabuf.enabled", false);
user_pref("media.navigator.streams.fake", true);
// Remote control (phone/dev.sh) would change some 80 settings for tests and leave
// them in the profile, the marks for the memory guard among them.
user_pref("remote.prefs.recommended", false);
// The graphics driver says that every buffer is two frames old, but it has three
// of them. Trusting that number left old pictures on the screen (the lock screen
// over Home). So every new frame is drawn in full.
user_pref("gfx.webrender.allow-partial-present-buffer-age", false);
// LuneOS answers at once when a hidden window asks for its next frame, which
// would keep the processor busy. A steady 60 per second does not.
user_pref("widget.wayland.vsync.enabled", false);
// Keep the graphics driver's compiled programs. Without this every start compiles
// them again at first use, with pauses of up to half a second.
user_pref("gfx.webrender.program-binary-disk", true);
// One process in reserve, so an app opens 0.2 s sooner. The engine's own limit
// for that is 4 GB of memory.
user_pref("dom.ipc.processPrelaunch.enabled", true);
user_pref("dom.ipc.processPrelaunch.lowmem_mb", 1024);
user_pref("dom.ipc.processPrelaunch.fission.number", 1);
user_pref("dom.ipc.processPrelaunch.delayMs", 300);
// Nobody drags a scroll bar on a phone, and a tap on the edge of a page is meant for
// what is there, not for the bar over it (AnserStartup.sys.mjs in the engine).
user_pref("apz.drag.enabled", false);
// Of the certificates that were withdrawn, the ones that matter most, as in Firefox
// for Android: the full list is over 20 MB at first.
user_pref("security.pki.crlite_channel", "compat");
