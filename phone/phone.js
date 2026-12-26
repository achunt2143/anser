// A phone's screen: about 420 dots per inch, 360 x 640 for the apps.
user_pref("layout.css.devPixelsPerPx", "3.0");
// Draw with the phone's graphics chip. There is no DRM device to ask first.
user_pref("gfx.webrender.all", true);
user_pref("widget.dmabuf.enabled", false);
user_pref("media.navigator.streams.fake", true);
// 3 GB of memory, shared with LuneOS.
user_pref("dom.ipc.processCount", 4);
user_pref("dom.ipc.processPrelaunch.enabled", false);
