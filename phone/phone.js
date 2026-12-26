// A phone's screen: about 420 dots per inch, 360 x 640 for the apps.
user_pref("layout.css.devPixelsPerPx", "3.0");
// Drawn by the processor for now. Set this to false to use the graphics chip:
// not yet seen working, because LuneOS returns no buffers of a hidden window.
user_pref("gfx.webrender.all", true);
user_pref("gfx.webrender.software", true);
// There is no DRM device.
user_pref("widget.dmabuf.enabled", false);
user_pref("media.navigator.streams.fake", true);
// 3 GB of memory, shared with LuneOS.
user_pref("dom.ipc.processCount", 4);
user_pref("dom.ipc.processPrelaunch.enabled", false);
// LuneOS answers at once when a hidden window asks for its next frame, which
// would keep the processor busy. A steady 60 per second does not.
user_pref("widget.wayland.vsync.enabled", false);
