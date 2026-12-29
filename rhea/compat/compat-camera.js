/* The old camera API (navigator.mozCameras) on top of getUserMedia, for apps
 * whose manifest asks for the camera. Loaded after compat.js. */
(function(win) {
  'use strict';

  const media = navigator.mediaDevices;
  if (!media || navigator.mozCameras) {
    return;
  }

  const HEIGHTS = [2160, 1440, 1080, 720, 480];
  const VIDEO_TYPES = ['video/mp4;codecs=avc1,mp4a.40.2',
    'video/webm;codecs=vp8,opus'];

  // On a phone with Anser the camera can do more than send pictures: "camera"
  // takes wishes for it. How far its picture has to turn to stand upright is
  // the angle; the pictures of getUserMedia are turned already.
  const { call, device, eventHooks } = win.__rheaCompat || {};
  const wishes = !!(device && device('camera'));
  const camera = (what, args) =>
    call('phone', { op: `camera.${what}`, args });
  const NUMBERS = { back: { camera: 0, angle: 90 },
    front: { camera: 1, angle: 270 } };
  const opened = new Map(); // number -> CameraControl
  // To start small there has to be another way to know the largest.
  const SMALLER = 'getCapabilities' in MediaStreamTrack.prototype ?
    { '720p': [1280, 720], '480p': [720, 480] } : {};
  const RESTART_MS = 4000;
  const OLD_MS = 300;

  const size = (width, height) => ({ width, height });
  const failure = name => Object.assign(new Error(name), { name });

  /** An event with extra properties, as the old API delivered them. */
  function fire(target, type, properties) {
    target.dispatchEvent(Object.assign(new Event(type), properties));
  }

  function capabilitiesOf(track, sizes, about) {
    const able = track.getCapabilities ? track.getCapabilities() : {};
    const { flash = [], focus = [], scene = [] } = about ? about.modes : {};
    const touch = about ? about.areas : 0;
    const mp4 = !!(about && about.video) ||
      MediaRecorder.isTypeSupported(VIDEO_TYPES[0]);
    const profiles = {};
    for (const { width, height } of sizes.filter(s => s.height <= 1080)) {
      profiles[`${height}p`] = {
        name: `${height}p`,
        containerFormat: mp4 ? 'mp4' : 'webm',
        mimeType: mp4 ? 'video/mp4' : 'video/webm',
        audio: { codec: mp4 ? 'aac' : 'opus', bitsPerSecond: 128000,
          samplesPerSecond: 48000, channels: 1 },
        video: { codec: mp4 ? 'h264' : 'vp8', bitsPerSecond: width * height * 5,
          framesPerSecond: 30, width, height, size: size(width, height) }
      };
    }
    return {
      previewSizes: sizes,
      pictureSizes: about && about.sizes.length ?
        about.sizes.map(([w, h]) => size(w, h)) : sizes,
      thumbnailSizes: [size(320, 240)],
      videoSizes: sizes,
      fileFormats: ['jpeg'],
      whiteBalanceModes: ['auto'],
      sceneModes: scene.length ? scene : ['auto'],
      effects: ['none'],
      flashModes: flash.includes('on') ? [...flash, 'torch'] :
        able.torch ? ['off', 'on', 'torch'] : ['off'],
      focusModes: touch ? focus : ['fixed'],
      zoomRatios: about ? about.zooms : [1],
      maxFocusAreas: touch,
      maxMeteringAreas: touch,
      maxDetectedFaces: 0,
      minExposureCompensation: 0,
      maxExposureCompensation: 0,
      exposureCompensationStep: 0,
      recorderProfiles: profiles,
      isoModes: ['auto'],
      meteringModes: []
    };
  }

  class CameraControl extends EventTarget {
    constructor(stream, name, about, small) {
      super();
      this.stream = stream;
      this.camera = name;
      this._track = stream.getVideoTracks()[0];
      const now = this._track.getSettings();
      let width = Math.max(now.width, now.height);
      let height = Math.min(now.width, now.height);
      this._height = height;
      if (small) {
        const able = this._track.getCapabilities();
        width = Math.min(1920, able.width.max);
        height = Math.min(1080, able.height.max);
      }
      // A phone's 480p is 720 wide, as on Android; it has no other.
      const sizes = HEIGHTS.filter(h => h < height).map(h => size(
        about && h === 480 ? 720 : Math.round(width / height * h / 2) * 2, h));
      this.capabilities = capabilitiesOf(this._track,
        [size(width, height), ...sizes], about);
      this._phone = about ? {
        camera: NUMBERS[name].camera,
        angle: typeof about.angle === 'number' ?
          about.angle : NUMBERS[name].angle,
        video: !!about.video
      } : null;
      if (about) {
        opened.set(this._phone.camera, this);
      }
      // A phone's sensor lies on its side; what getUserMedia gives is upright.
      this.sensorAngle = 0;
      this._modes = { flashMode: 'off', sceneMode: 'auto', zoom: 1,
        focusMode: this.capabilities.focusModes[0] };
      this._areas = [];
      this.isoMode = 'auto';
      this.whiteBalanceMode = 'auto';
      this._pictureSize = this.capabilities.pictureSizes[0];
      this._track.addEventListener('ended', () =>
        fire(this, 'close', { reason: 'HardwareReleased' }));
    }

    /** Changes of the camera go out one after the other, the last one wins. */
    _set(name, value, modes) {
      if (this._modes[name] === value) {
        return;
      }
      this._modes[name] = value;
      if (!this._phone) {
        return;
      }
      Object.assign(this._changes = this._changes || {}, modes);
      if (!this._changing) {
        this._changing = (async () => {
          while (this._changes) {
            const next = this._changes;
            this._changes = null;
            await camera('set', { camera: this._phone.camera, modes: next })
              .catch(e => console.warn('camera: ' + e.message));
          }
          this._changing = null;
        })();
      }
    }

    get flashMode() { return this._modes.flashMode; }
    set flashMode(mode) {
      const torch = mode === 'torch';
      this._set('flashMode', mode, { torch, flash: torch ? 'off' : mode });
    }
    get focusMode() { return this._modes.focusMode; }
    set focusMode(mode) { this._set('focusMode', mode, { focus: mode }); }
    get sceneMode() { return this._modes.sceneMode; }
    set sceneMode(mode) { this._set('sceneMode', mode, { scene: mode }); }
    get zoom() { return this._modes.zoom; }
    set zoom(zoom) { this._set('zoom', zoom, { zoom }); }

    _configuration(options) {
      const { mode = 'picture', pictureSize, recorderProfile } = options || {};
      const { pictureSizes, recorderProfiles, previewSizes } =
        this.capabilities;
      const wanted = pictureSize && pictureSizes.find(s =>
        s.width === pictureSize.width && s.height === pictureSize.height);
      this._pictureSize = wanted || pictureSizes[0];
      this._profile = recorderProfiles[recorderProfile] ? recorderProfile :
        Object.keys(recorderProfiles)[0];
      return {
        mode, previewSize: previewSizes[0], pictureSize: this._pictureSize,
        recorderProfile: this._profile
      };
    }

    /** The stream in the size of the video, or for photos as large as it was. */
    _resize({ mode, previewSize, recorderProfile }) {
      const { width, height } = mode === 'video' && recorderProfile ?
        this.capabilities.recorderProfiles[recorderProfile].video : previewSize;
      if (height !== this._height) {
        this._height = height;
        this._resizing = this._track.applyConstraints({
          width: { ideal: width }, height: { ideal: height }
        }).then(() => this._arrived(height),
          e => console.warn('camera: ' + e.message));
      }
      return this._resizing;
    }

    /** A phone starts its camera anew for another size: nearly 3 seconds. */
    async _arrived(height) {
      const video = document.createElement('video');
      video.muted = true;
      await new Promise(done => {
        // The last pictures from before come in the new size, too, at once.
        const since = performance.now() + OLD_MS;
        const look = (now, picture) =>
          performance.now() > since &&
            Math.min(picture.width, picture.height) === height ?
            done() : video.requestVideoFrameCallback(look);
        if (video.requestVideoFrameCallback) {
          video.requestVideoFrameCallback(look);
        }
        setTimeout(done, RESTART_MS);
        video.srcObject = this.stream;
        video.play().catch(done);
      });
      video.srcObject = null;
    }

    async setConfiguration(options) {
      const configuration = this._configuration(options);
      // As the hardware did: the preview stops, then starts in the new mode.
      fire(this, 'previewstatechange', { newState: 'stopped' });
      await this._resize(configuration);
      setTimeout(() =>
        fire(this, 'previewstatechange', { newState: 'started' }));
      return configuration;
    }

    getPictureSize() { return this._pictureSize; }
    setPictureSize(value) { this._pictureSize = value; }
    getThumbnailSize() { return this.capabilities.thumbnailSizes[0]; }
    setThumbnailSize() {}
    /** Areas go from -1000 to 1000, in the upright picture. */
    setFocusAreas(areas) {
      this._areas = (areas || []).map(({ left, top, right, bottom }) => {
        const [l, t, r, b] = [left, top, right, bottom].map(n =>
          Math.round((n + 1000) / 2));
        return this._phone && this._phone.angle === 270 ?
          [1000 - b, l, 1000 - t, r] : [t, 1000 - r, b, 1000 - l];
      });
    }
    setMeteringAreas() {}
    async autoFocus() {
      if (!this._phone || !this.capabilities.maxFocusAreas) {
        return true;
      }
      const { sharp } = await camera('focus',
        { camera: this._phone.camera, areas: this._areas });
      this._modes.focusMode = 'auto';
      return sharp;
    }
    resumeContinuousFocus() {
      if (this._phone && this.capabilities.maxFocusAreas) {
        this._modes.focusMode = 'auto';
        this.focusMode = 'continuous-picture';
      }
    }
    startFaceDetection() {}
    stopFaceDetection() {}

    /** Draws the current picture; `rotation` in degrees clockwise. */
    async _capture({ width, height }, rotation, type) {
      const video = document.createElement('video');
      video.muted = true;
      video.srcObject = this.stream;
      await video.play();
      const upright = video.videoHeight > video.videoWidth;
      if (upright) {
        [width, height] = [height, width];
      }
      const turned = Math.abs(rotation || 0) % 180 === 90;
      const canvas = new OffscreenCanvas(turned ? height : width,
        turned ? width : height);
      const context = canvas.getContext('2d');
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate((rotation || 0) * Math.PI / 180);
      context.drawImage(video, -width / 2, -height / 2, width, height);
      video.srcObject = null;
      return canvas.convertToBlob({ type, quality: 0.92 });
    }

    async takePicture(options) {
      const { pictureSize, rotation } = options || {};
      if (this._phone) {
        await this._changing;
        const { width, height } = pictureSize || this._pictureSize;
        const { data } = await camera('photo', { camera: this._phone.camera,
          width, height,
          turn: (this._phone.angle + (rotation || 0) + 360) % 360 });
        return new Blob([data], { type: 'image/jpeg' });
      }
      const blob = await this._capture(pictureSize || this._pictureSize,
        rotation, 'image/jpeg');
      fire(this, 'shutter');
      return blob;
    }

    resumePreview() {
      fire(this, 'previewstatechange', { newState: 'started' });
    }

    async startRecording(options, storage, path) {
      if (this._recorder || this._recording) {
        throw failure('NS_ERROR_IN_PROGRESS');
      }
      await this._resizing;
      const { video } = this.capabilities.recorderProfiles[this._profile];
      const { maxFileSizeBytes, createPoster, rotation } = options || {};
      if (this._phone && this._phone.video) {
        await this._changing;
        const turn = (this._phone.angle + (rotation || 0) + 360) % 360;
        const rec = this._recording = {
          path, storage, stopping: null, limited: false, done: false
        };
        try {
          await camera('record', {
            camera: this._phone.camera, path,
            width: video.width, height: video.height,
            rate: video.framesPerSecond, bitsPerSecond: video.bitsPerSecond,
            turn, bytes: maxFileSizeBytes || 0
          });
        } catch (e) {
          if (this._recording === rec) {
            this._recording = null;
          }
          if (!String(e && e.message || e).includes('NotSupportedError')) {
            throw e;
          }
          this._phone.video = false;
        }
        if (this._recording === rec) {
          this._state('Started');
          if (createPoster) {
            this._capture(video.size, rotation, 'image/jpeg').then(
              data => fire(this, 'poster', { data }),
              () => this._state('PosterFailed'));
          }
          return;
        }
      }
      let sound = null;
      try {
        sound = await media.getUserMedia({ audio: true });
      } catch (e) {
        console.warn('Recording without sound: ' + e.message);
      }
      const recorder = this._recorder = new MediaRecorder(
        new MediaStream([this._track, ...(sound ? sound.getTracks() : [])]), {
          mimeType: VIDEO_TYPES.find(t => MediaRecorder.isTypeSupported(t)),
          videoBitsPerSecond: video.bitsPerSecond
        });
      const parts = [];
      let bytes = 0;
      recorder.ondataavailable = ({ data }) => {
        parts.push(data);
        bytes += data.size;
        if (maxFileSizeBytes && bytes >= maxFileSizeBytes &&
            recorder.state === 'recording') {
          this._state('FileSizeLimitReached');
          this.stopRecording();
        }
      };
      recorder.onstop = () => {
        (sound ? sound.getTracks() : []).forEach(t => t.stop());
        this._recorder = null;
        const type = recorder.mimeType.split(';')[0];
        const saving = storage.addNamed(new Blob(parts, { type }), path);
        saving.onsuccess = () => this._state('Stopped');
        saving.onerror = () => {
          this._state('MediaRecorderFailed');
          this._state('Stopped');
        };
      };
      recorder.onerror = () => this._state('MediaRecorderFailed');
      await new Promise(done => {
        recorder.onstart = done;
        recorder.start(1000);
      });
      this._state('Started');
      if (createPoster) {
        this._capture(video.size, rotation, 'image/jpeg').then(
          data => fire(this, 'poster', { data }),
          () => this._state('PosterFailed'));
      }
    }

    _finishRecording(rec, failed, after) {
      if (rec.done) {
        return;
      }
      rec.done = true;
      if (this._recording === rec) {
        this._recording = null;
      }
      if (failed) {
        this._state('MediaRecorderFailed');
        this._state('Stopped');
        if (after) {
          after();
        }
        return;
      }
      if (after) {
        this._closing = true;
      }
      const finish = bad => {
        this._closing = false;
        if (bad) {
          this._state('MediaRecorderFailed');
        }
        this._state('Stopped');
        if (after) {
          after();
        }
      };
      const empty = new Blob([], { type: 'video/mp4' });
      const saving = rec.storage.appendNamed ?
        rec.storage.appendNamed(empty, rec.path) :
        rec.storage.addNamed(empty, rec.path);
      saving.onsuccess = () => finish(false);
      saving.onerror = () => finish(true);
    }

    _state(newState) {
      fire(this, 'recorderstatechange', { newState });
    }

    stopRecording() {
      if (this._recording && !this._recording.stopping) {
        const rec = this._recording;
        rec.stopping = camera('stop', { camera: this._phone.camera }).then(
          answer => {
            if (answer && answer.limit && !rec.limited) {
              rec.limited = true;
              this._state('FileSizeLimitReached');
            }
            this._finishRecording(rec, false);
          },
          () => this._finishRecording(rec, true));
      }
      if (this._recorder && this._recorder.state !== 'inactive') {
        this._recorder.stop();
      }
    }

    pauseRecording() { if (this._recorder) { this._recorder.pause(); } }
    resumeRecording() { if (this._recorder) { this._recorder.resume(); } }

    release() {
      this.stopRecording();
      const stopping = this._recording && this._recording.stopping;
      const close = () => {
        if (this._phone && opened.get(this._phone.camera) === this) {
          opened.delete(this._phone.camera);
        }
        this.stream.getTracks().forEach(track => track.stop());
      };
      return stopping ? stopping.then(close, close) :
        (close(), Promise.resolve());
    }
  }

  if (wishes) {
    const closeCamera = number => {
      const control = opened.get(number);
      if (control) {
        opened.delete(number);
        fire(control, 'close', { reason: 'HardwareReleased' });
      }
    };
    eventHooks.set('camera', ({ what, camera: number, limit, error, cut }) => {
      const control = opened.get(number);
      if (!control) {
        return;
      }
      if (what === 'shutter') {
        fire(control, 'shutter');
      } else if (what === 'limit' && control._recording &&
          !control._recording.limited) {
        control._recording.limited = true;
        control._state('FileSizeLimitReached');
      } else if (what === 'recorded' && control._recording) {
        const rec = control._recording;
        if (limit && !rec.limited) {
          rec.limited = true;
          control._state('FileSizeLimitReached');
        }
        control._finishRecording(rec, !!error,
          cut ? () => closeCamera(number) : null);
      } else if (what === 'closed' && !control._recording &&
          !control._closing) {
        closeCamera(number);
      }
    });
  }

  navigator.mozCameras = {
    getListOfCameras: () => ['back', 'front'],

    async getCamera(name, options) {
      const { mode, recorderProfile } = options || {};
      const small = mode === 'video' && SMALLER[recorderProfile];
      const [width, height] = small || [1920, 1080];
      const stream = await media.getUserMedia({
        video: {
          facingMode: { ideal: name === 'front' ? 'user' : 'environment' },
          width: { ideal: width }, height: { ideal: height }
        }
      });
      const about = wishes && await camera('about', NUMBERS[name]).catch(e => {
        console.warn('camera: ' + e.message);
      });
      const control = new CameraControl(stream, name, about, small);
      if (control.capabilities.maxFocusAreas) {
        control.focusMode = 'continuous-picture';
      }
      const configuration = control._configuration(options);
      await control._resize(configuration);
      return { camera: control, configuration };
    }
  };

  // <video>.mozSrcObject accepted a camera as well as a stream.
  Object.defineProperty(HTMLMediaElement.prototype, 'mozSrcObject', {
    configurable: true,
    enumerable: true,
    get() { return this.__rheaSource || this.srcObject; },
    set(source) {
      this.__rheaSource = source;
      this.srcObject = source instanceof CameraControl ? source.stream : source;
    }
  });
})(window);
