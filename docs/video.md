# Video recording and playback

28 December 2026 · [Phone test configuration](status.md#phone-hardware)

**Recording uses hardware acceleration. Playback still uses the CPU.** The rear camera recorded 1080p H.264 at about 29.5 fps with a live preview. During a separate 720p H.264 playback test, the phone dropped roughly half the frames.

## Recording pipeline

LuneOS places `libgstdroid.so` in `/usr/lib/gstreamer-1.0-gated`. Run `gst-inspect-1.0` through `/usr/bin/gst-droid-env` to see the same plugins as `anser-camera@.service`. The hardware tests used `droidcamsrc`, `droidvenc` and `droidvdec` through libdroidmedia and Qualcomm's OpenMAX drivers.

The first approach used the camera's compressed `vidsrc` output. It reached 29.8 fps at 1080p, but starting the encoder took about 1.4 seconds. During recording, the Camera1 driver stopped sending the raw NV21 callbacks that Rhea needed for its viewfinder. The remaining opaque buffer handles couldn't travel over `camera.sock` as raw pixels.

[The camera service](../phone/image/root/usr/libexec/anser-camera) now splits the `vfsrc` preview stream with a GStreamer `tee`.

1. The preview branch sends NV21 frames to Gecko over `camera.sock`.
2. The recording branch ends in an `appsink` that drops unused frames while idle.
3. When recording starts, a second pipeline feeds frames through `appsrc`, `videoconvert`, `droidvenc` and `h264parse` into `mp4mux`. PulseAudio supplies audio for AAC encoding. The service can retry without audio if capture fails.

[The camera compatibility layer](../rhea/compat/compat-camera.js) can fall back to MediaRecorder and WebM when the hardware path is unavailable.

### Audio and orientation

The first video frame establishes a monotonic time origin. The recorder discards earlier audio, then advances audio timestamps by sample duration. It resynchronises after gaps longer than 50 ms.

The app combines sensor orientation with device rotation. The recorder writes an orientation tag into the MP4 track matrix, avoiding a pixel rotation on every frame. Tests checked rotation metadata. Physical landscape capture still needs verification.

### Recovering interrupted recordings

[The device service](../phone/image/root/usr/libexec/anser.d/camera.py) validates the destination under `run/profile/rhea/sdcard` and creates a hidden `.part` file beside it. GStreamer writes directly to storage in one-second MP4 fragments. A clean stop moves the file into place.

If the camera process dies, the device service scans the MP4 boxes and discards incomplete data after the last complete `moof` and `mdat` pair. It also checks leftover files at startup. Recoverable clips appear in the media library. Empty or unusable files are removed. The `recorded` event with `cut: true` lets Camera reset its controls before the device closes.

### Recording measurements

The 1080p tests used a 10 Mbit/s H.264 target and 128 kbit/s AAC at 48 kHz. CPU percentages count 100% per core across eight cores.

| Test | Recording | Preview | Audio and resource observations |
| --- | --- | --- | --- |
| Rear 1080p, Camera app | 29.47 fps | Live | Audio and video spans differed by 1 ms. The file was 5.38 MB. |
| Rear 1080p, test script | 29.32–29.58 fps | 29.7–30.2 fps | End times differed by 86–105 ms. CPU 184%, peak RSS 160 MB. |
| Front 1080p | 29.00 fps | 30.0 fps | 3.01 s clip. CPU 180%, peak RSS 170 MB. |
| Rear 720p | 29.99 fps | 30.0 fps | 1.51 s clip. CPU 130%. |

With a 1.2 MB limit, the recorder stopped at 778–867 KB and produced playable files. Killing the camera service after 2.6 seconds recovered 1.96 seconds of video and 1.00 second of audio in the scripted test. In Camera, stopping the service after 3.3 seconds recovered a 3.47 MB clip and thumbnail. Neither run left a partial file.

On a computer, `python3 phone/tests/video.py` exercises recording and recovery using `videotestsrc`, `audiotestsrc` and `x264enc`. It doesn't measure phone hardware performance.

## Playback investigation

The phone build of Firefox ESR 153 decodes video through FFmpeg in the remote data decoder process. Two factors may contribute to dropped frames.

- `FFmpegVideoDecoder.cpp` chooses the thread count from display width. A portrait 720 × 1280 clip gets two threads, while a landscape 1280 × 720 clip gets four.
- Decoded frames pass through shared memory and upload as planar textures. WebRender redraws the full 1080 × 1920 surface because the display bridge reports an incorrect [buffer age](status.md#display-latency).

### Decoder benchmarks

These GStreamer benchmarks used high-motion H.264 streams at 8 Mbit/s for 720p and 14 Mbit/s for 1080p. Each entry lists frames per second and CPU usage. The benchmarks exclude browser compositing.

| Stream | FFmpeg, one thread | FFmpeg, all cores | Hardware, I420 | Hardware, native buffers |
| --- | --- | --- | --- | --- |
| 1280 × 720 | 38.1 fps (97%) | 211.6 fps (516%) | 75.3 fps (93%) | 77.1 fps (93%) |
| 1920 × 1080 | 17.1 fps (97%) | 121.0 fps (625%) | 44.1 fps (86%) | 48.2 fps (60%) |

Both hardware paths exceeded 30 fps in isolation. The all-core software decoder had the highest throughput and also used the most CPU. The next test needs to measure dropped frames, CPU load and audio sync during actual playback in Rhea.

## Proposed playback design

Start with a socket-activated `anser-video` service under `gst-droid-env`. A Gecko `PlatformDecoderModule` would send compressed packets to `/run/anser/video.sock` and read decoded I420 frames from a shared `memfd` ring into `PlanarYCbCrImage`. Keep FFmpeg as the fallback.

This design keeps vendor codecs in a separate process and reuses Gecko's video rendering path. It still requires brokered socket access, buffer validation and a texture upload. At 30 fps, tightly packed 8-bit I420 represents about 41.5 MB/s at 720p and 93.3 MB/s at 1080p before padding or extra copies.

Three alternatives have different costs.

| Approach | Main trade-off |
| --- | --- |
| Load `libdroidmedia.so` in Gecko | Requires vendor colour conversion and broader device access inside the decoder process. A driver fault could crash that process. |
| Import native buffers into WebRender | Avoids a copy but requires gralloc and EGL integration. The 1080p benchmark saved 26 percentage points of CPU compared with I420 output. |
| Place a GStreamer surface behind Rhea | Could work for a standalone player. Inline web video would require synchronising scrolling, clipping, rotation and controls across surfaces. |

Separately, test software decoding with thread counts based on the longer display dimension. Compare portrait and landscape clips before adopting the change.
