# Video on the phone's video chip

28 December 2026. Recording on the video chip is built and measured on the Xperia XA2. Playing on the video chip is investigated and compared below, and not built yet.

## What is on the phone

`gst-inspect-1.0` in a plain root shell finds none of `gst-droid`'s elements because LuneOS keeps `libgstdroid.so` in `/usr/lib/gstreamer-1.0-gated`, behind `/usr/bin/gst-droid-env` (`/run/gst-droid/environment`). Started through `gst-droid-env`, as `anser-camera@.service` is, GStreamer has all seven elements of `gst-droid`: `droidcamsrc`, `droidvenc`, `droidvdec`, `droidaenc`, `droidadec`, `droideglsink` and `droidvideotexturesink`.

Both `droidvenc` and `droidvdec` work on the Xperia XA2, and both also run under Anser's own unprivileged user (`uid 5599`, group `media`). Through `libdroidmedia`, they use Qualcomm's OpenMAX drivers declared in `/vendor/etc/media_codecs.xml`: hardware encoders for H.264, HEVC, VP8, MPEG-4 and H.263, and hardware decoders for H.264, HEVC, VP8, VP9, MPEG-4 and H.263.

## Recording

### What was tried, and why `vfsrc` is split

`droidcamsrc` has a third pad, `vidsrc`, which can output hardware-compressed `video/x-h264` directly (`29.8` pictures a second in 1080p). Tried on the phone with `mode=2` and `start-capture`, it had two drawbacks on Qualcomm's Camera1 driver:

1. While video capture on `vidsrc` runs, the driver stops sending raw `NV21` preview callbacks (`use_raw_data=1`) on `vfsrc`, so the viewfinder in Camera would freeze until recording ends. (`vfsrc` does go on delivering `DroidMediaQueueBuffer` frames during capture, as 1-byte opaque handles that cannot be sent as `NV21` bytes over `camera.sock` without mapping or GPU readback.)
2. `start-capture` takes about `1.4 s` to start the encoder before the first picture arrives.

Splitting `vfsrc` (`tee`) while keeping `vidsrc` on a `fakesink` avoids both:

- One branch of `vfsrc` sends `NV21` frames to the engine over `camera.sock` at 30 pictures a second, without pause.
- The second branch ends in an `appsink` with `emit-signals=false` and `drop=true`, so it does no Python work while no video is being recorded.
- On `record`, `anser-camera` starts a second GStreamer pipeline (`appsrc -> videoconvert -> droidvenc -> h264parse -> taginject -> mp4mux -> filesink`, together with `pulsesrc -> audioconvert -> avenc_aac -> aacparse -> mux.audio_0`) and connects `new-sample` on the `appsink`. Recording starts at once, and if PulseAudio or the microphone fails to open, it retries without sound rather than failing.

### Sound, turn and saving

- **Keeping sound in step.** Audio buffers that arrive before the first video frame are dropped. The first video frame sets a `CLOCK_MONOTONIC` origin (`pts = 0`); later video frames take monotonic timestamps from that origin, and audio timestamps advance from the same origin by each buffer's sample duration (resyncing forward only if PulseAudio ever pauses by more than `50 ms`), and stop at the same instant as the video.
- **Turning without processor work.** `anser-camera` reports the sensor's `sensor-orientation` in `about` (`90` on the back camera, `270` on the front). `compat-camera.js` adds how the phone is held, and `taginject` writes `image-orientation=rotate-90`, `rotate-180` or `rotate-270` into MP4's `tkhd` matrix. The engine reads that matrix and shows an upright `1080 x 1920` video without rotating pixels during recording.
- **Saving without copies in memory, even when cut off.** `anser.d/camera.py` checks that the requested path stays inside `run/profile/rhea/sdcard`, refuses hidden names, links, `..`, non-`.mp4` names and existing files, and gives `anser-camera` a hidden `.part` file beside the target. `filesink` writes straight to `/userdata` (not `/run` in memory), and `mp4mux fragment-duration=1000` flushes a self-contained 1-second MP4 fragment each second. On normal `EOS` (including when the camera socket closes mid-recording), `anser-camera` moves the `.part` file into place under user `5599:505`. If `anser-camera` is killed (`SIGKILL`) or the battery runs empty, `anser.d/camera.py` walks the `.part` file's ISO BMFF boxes (at once when `camera-N.ctl` closes, and again for any leftover `.part` files when `anser-devices` starts), truncates any unfinished trailing fragment after the last complete `moof` + `mdat`, moves recoverable clips into place under `5599:505`, and deletes empty or unrecoverable `.part` files. It then sends `recorded` (`cut: true`) before `closed`, so `compat-camera.js` calls `storage.appendNamed` (giving `RheaBus`'s `device-storage:videos` check and `storage-change` for Camera, Gallery and Video) and finishes `Stopped` before closing the camera (`HardwareReleased`), and Camera leaves `"Stop"` without needing a tap.
- **Other phones and computers.** `about` sets `video: true` only when `droidvenc`, `h264parse` and `mp4mux` are all available, and `compat-camera.js` also falls back to `MediaRecorder` if `camera.record` ever answers `NotSupportedError`. Any Halium phone with `gst-droid` uses its video chip and saves `.mp4`; computers and devices without `droidvenc` record `.webm` through `MediaRecorder` as before.

### Measured

On the Xperia XA2 (in Camera and in `phone/tests/video.py`, `10 Mbit/s` H.264 + `128 kbit/s` `48 kHz` AAC):

| Camera and size | Recorded rate | Live preview | Sound sync | Load and memory |
| --- | --- | --- | --- | --- |
| Back, `1920 x 1080`, in Camera | `29.47` fps (`129` frames in `4.34 s`) | live viewfinder + thumbnail | `1 ms` span difference (`4.34 s` vs `4.34 s`) | `5.38 MB` file in `DCIM/100MZLLA` |
| Back, `1920 x 1080`, `video.py` | `29.32`–`29.58` fps (`118`–`120` frames in `4.0 s`) | `29.7`–`30.2` fps | `86`–`105 ms` end difference | `184%` of `800%` CPU, `160 MB` peak RSS (`MemoryMax=300M`) |
| Front, `1920 x 1080` | `29.00` fps (`87` frames in `3.00 s`) | `30.0` fps | `3.01 s` total | `180%` of `800%` CPU, `170 MB` peak RSS |
| Back, `1280 x 720` | `29.99` fps (`45` frames in `1.50 s`) | `30.0` fps | `1.51 s` total | `130%` of `800%` CPU |

With a `1.2 MB` byte cap in 1080p, recording stopped by itself at `778`–`867 KB` (`16`–`22` frames), wrote a playable MP4, and raised the `limit` and `recorded` events. With `systemctl kill -s KILL 'anser-camera@*'` after `2.6 s` of 1080p recording (`video.py`) and after `3.3 s` in Camera, the completed 1-second fragments were saved (`58` frames / `1.96 s` with `1.00 s` of audio in `video.py`; `3.47 MB` in Camera with its `"Last video"` thumbnail), zero `.part` files remained in `DCIM`, and Camera left `"Stop"` by itself. On the computer, `python3 phone/tests/video.py` tests the same `anser-camera` and `camera.py` recovery logic against `videotestsrc`, `audiotestsrc` and `x264enc`.

---

## Playing: report and recommendation

### Why 720p H.264 drops frames today

Firefox ESR 153 on the phone loads `/usr/lib/libavcodec.so.62` in its `RDD Process` and decodes on the Cortex-A53 cores. Two things hold it back:

1. **Two threads for upright videos.** In `dom/media/platforms/ffmpeg/FFmpegVideoDecoder.cpp` (`InitCodecContext`), the thread count is chosen from `mInfo.mDisplay.width` alone: `2` threads below `1024` pixels, `4` from `1024` to `2047`. Any upright 720p phone video has `display_width = 720` (`720 x 1280`), so it gets only 2 threads.
2. **Full-screen drawing on every frame.** Each decoded frame is copied through shared memory to the parent process, uploaded as three planar Y/Cb/Cr textures, and composited in a full `1080 x 1920` pass (`gfx.webrender.allow-partial-present-buffer-age` is `false` because libhybris misreports buffer age). Under load, software decoding and full-frame drawing contend for the same cores.

Measured on the Xperia XA2 with high-movement H.264 streams (`8 Mbit/s` in 720p, `14 Mbit/s` in 1080p), comparing FFmpeg in software (`avdec_h264`) with `droidvdec` on the video chip:

| Stream | `avdec_h264`, 1 thread | `avdec_h264`, all cores | `droidvdec` -> `I420` memory | `droidvdec` -> `DroidMediaQueueBuffer` |
| --- | --- | --- | --- | --- |
| `1280 x 720` H.264 | `38.1` fps (`97%` CPU) | `211.6` fps (`516%` CPU) | `75.3` fps (`93%` CPU) | `77.1` fps (`93%` CPU) |
| `1920 x 1080` H.264 | `17.1` fps (`97%` CPU) | `121.0` fps (`625%` CPU) | `44.1` fps (`86%` CPU) | `48.2` fps (`60%` CPU) |

Even when outputting plain `I420` buffers in system memory, `droidvdec` decodes 720p at `2.5x` real time and 1080p at `1.5x` real time while freeing five processor cores (`86%` vs `625%` CPU).

### The four ways

#### 1. A small decoder service (`anser-video`) + a `PlatformDecoderModule` over shared memory

- **How.** Add a socket-activated service `/run/anser/video.sock` (started through `gst-droid-env` as user `anser`, `uid 5599`), following the pattern of `anser-camera` and `video_capture_anser.cc`. In the engine, add a small `AnserDecoderModule` in `dom/media/platforms/` that runs only when `/run/anser/video.sock` exists (brokered or connected from the decoder process). It sends codec configuration and compressed H.264, VP8, VP9 or HEVC packets over the socket, and reads decoded `I420` pictures from a shared `memfd` ring into `PlanarYCbCrImage`. Where `/run/anser/video.sock` does not exist (on a computer, or on a device without `gst-droid`), the engine uses `FFmpegVideoDecoder` unchanged.
- **Cost.** One engine build, about 350 lines of self-contained C++ in `dom/media/platforms/` plus about 150 lines for `anser-video`. No changes in `gfx/` or WebRender. Decoded `I420` frames are still copied once into shared memory (`4.5 MB/s` at 720p30, `9.3 MB/s` at 1080p30 — already included in the `75.3` and `44.1` fps measurements above) and uploaded as Y/Cb/Cr textures as today.
- **Strengths.** Works for every `<video>` in Video, Gallery, Camera and Browser; works across Halium phones because `gst-droid` already converts vendor tile formats (such as Qualcomm's `NV12_64Z32`) to `I420`; keeps the engine's sandboxes intact; and never loads Android's `bionic` or `libhybris` libraries into a Gecko process, so driver faults or TLS limits cannot bring the engine down.

#### 2. Load `libdroidmedia.so` directly inside the engine (`I420`)

- **How.** A `PlatformDecoderModule` in Gecko loads `libdroidmedia.so` with `dlopen` (as Sailfish's browser did), calls `droid_media_codec_create_decoder`, and copies decoded buffers into `PlanarYCbCrImage`.
- **Cost.** One engine build, about 600 lines of C++, plus re-implementing `gst-droid`'s vendor colour-format and stride conversions. Worse, Android's codec bridge needs `/dev/hwbinder`, `/dev/vndbinder`, `/dev/binder`, `/dev/ion` and `/vendor` libraries inside the decoder process, which weakens the RDD sandbox, uses extra static TLS in every decoder process, and crashes RDD if a vendor codec faults. Throughput is no higher than Way 1 because it still outputs `I420` to WebRender.

#### 3. Zero-copy hardware textures (`DroidMediaQueueBuffer` -> `EGLImageKHR` -> WebRender)

- **How.** Decode into Android gralloc `ANativeWindowBuffer` handles inside the engine's compositor thread (the phone has no DRM device and `widget.dmabuf.enabled` is `false`, so gralloc buffers cannot cross processes as Linux DMA-BUF prime descriptors), wrap each buffer with `eglCreateImageKHR(EGL_NATIVE_BUFFER_ANDROID)`, and sample it as `GL_TEXTURE_EXTERNAL_OES` in WebRender.
- **Cost.** About 1,500 to 2,500 lines of C++ across `dom/media`, `gfx/layers` and `gfx/webrender_bindings` that must be maintained across engine upgrades, and running Android 9 vendor OMX drivers inside the unsandboxed parent process on untrusted videos from the web. On this phone it saves only about a quarter of one core at 1080p (`60%` vs `86%` CPU).

#### 4. External GStreamer surface behind a clear hole in Anser's window

- **How.** Play video in a separate GStreamer process (`droideglsink` or `waylandsink`) in a Wayland surface behind a transparent cutout in Anser's window, as planned for Waydroid, or only inside the Video app.
- **Cost.** Either leaves `<video>` in Browser, Gallery, Messages and Camera unaccelerated, or has to keep a cutout in step with page scrolling, clipping, rounded corners, controls and screen rotation across two processes, which lags visibly whenever the page moves.

### Recommendation

Build **Way 1** (`anser-video` under `gst-droid-env` + `AnserDecoderModule` using a `memfd` ring for `I420` frames), and at the same time change `FFmpegVideoDecoder.cpp` to size its thread count from `std::max(mDisplay.width, mDisplay.height)` so upright videos on machines without a video chip are not held to 2 threads. It gives smooth 720p and 1080p playback everywhere in Anser on any Halium phone with `gst-droid`, keeps the sandbox and process boundaries clean, and adds only one small, self-contained decoder module to the engine.
