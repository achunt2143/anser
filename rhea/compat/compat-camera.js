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

  const size = (width, height) => ({ width, height });
  const failure = name => Object.assign(new Error(name), { name });

  /** An event with extra properties, as the old API delivered them. */
  function fire(target, type, properties) {
    target.dispatchEvent(Object.assign(new Event(type), properties));
  }

  function capabilitiesOf(track, sizes) {
    const able = track.getCapabilities ? track.getCapabilities() : {};
    const profiles = {};
    for (const { width, height } of sizes.filter(s => s.height <= 1080)) {
      profiles[`${height}p`] = {
        name: `${height}p`,
        containerFormat: 'mp4',
        mimeType: 'video/mp4',
        audio: { codec: 'aac', bitsPerSecond: 128000, samplesPerSecond: 48000,
          channels: 1 },
        video: { codec: 'h264', bitsPerSecond: width * height * 5,
          framesPerSecond: 30, width, height, size: size(width, height) }
      };
    }
    return {
      previewSizes: sizes,
      pictureSizes: sizes,
      thumbnailSizes: [size(320, 240)],
      videoSizes: sizes,
      fileFormats: ['jpeg'],
      whiteBalanceModes: ['auto'],
      sceneModes: ['auto'],
      effects: ['none'],
      flashModes: able.torch ? ['off', 'on', 'torch'] : ['off'],
      focusModes: ['fixed'],
      zoomRatios: [1],
      maxFocusAreas: 0,
      maxMeteringAreas: 0,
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
    constructor(stream, name) {
      super();
      this.stream = stream;
      this.camera = name;
      this._track = stream.getVideoTracks()[0];
      const now = this._track.getSettings();
      const width = Math.max(now.width, now.height);
      const height = Math.min(now.width, now.height);
      const sizes = HEIGHTS.filter(h => h < height).map(h =>
        size(Math.round(width / height * h / 2) * 2, h));
      this.capabilities = capabilitiesOf(this._track,
        [size(width, height), ...sizes]);
      // A phone's sensor lies on its side; what getUserMedia gives is upright.
      this.sensorAngle = 0;
      this.flashMode = 'off';
      this.focusMode = 'fixed';
      this.isoMode = 'auto';
      this.whiteBalanceMode = 'auto';
      this.sceneMode = 'auto';
      this.zoom = 1;
      this._pictureSize = sizes[0] || size(width, height);
      this._track.addEventListener('ended', () =>
        fire(this, 'close', { reason: 'HardwareReleased' }));
    }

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

    setConfiguration(options) {
      const configuration = this._configuration(options);
      // As the hardware did: the preview stops, then starts in the new mode.
      fire(this, 'previewstatechange', { newState: 'stopped' });
      setTimeout(() =>
        fire(this, 'previewstatechange', { newState: 'started' }));
      return Promise.resolve(configuration);
    }

    getPictureSize() { return this._pictureSize; }
    setPictureSize(value) { this._pictureSize = value; }
    getThumbnailSize() { return this.capabilities.thumbnailSizes[0]; }
    setThumbnailSize() {}
    setFocusAreas() {}
    setMeteringAreas() {}
    autoFocus() { return Promise.resolve(true); }
    resumeContinuousFocus() {}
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
      const blob = await this._capture(pictureSize || this._pictureSize,
        rotation, 'image/jpeg');
      fire(this, 'shutter');
      return blob;
    }

    resumePreview() {
      fire(this, 'previewstatechange', { newState: 'started' });
    }

    async startRecording(options, storage, path) {
      if (this._recorder) {
        throw failure('NS_ERROR_IN_PROGRESS');
      }
      let sound = null;
      try {
        sound = await media.getUserMedia({ audio: true });
      } catch (e) {
        console.warn('Recording without sound: ' + e.message);
      }
      const { video } = this.capabilities.recorderProfiles[this._profile];
      const recorder = this._recorder = new MediaRecorder(
        new MediaStream([this._track, ...(sound ? sound.getTracks() : [])]), {
          mimeType: VIDEO_TYPES.find(t => MediaRecorder.isTypeSupported(t)),
          videoBitsPerSecond: video.bitsPerSecond
        });
      const parts = [];
      let bytes = 0;
      const { maxFileSizeBytes, createPoster } = options || {};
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
        this._capture(video.size, options.rotation, 'image/jpeg').then(
          data => fire(this, 'poster', { data }),
          () => this._state('PosterFailed'));
      }
    }

    _state(newState) {
      fire(this, 'recorderstatechange', { newState });
    }

    stopRecording() {
      if (this._recorder && this._recorder.state !== 'inactive') {
        this._recorder.stop();
      }
    }

    pauseRecording() { this._recorder.pause(); }
    resumeRecording() { this._recorder.resume(); }

    release() {
      this.stopRecording();
      this.stream.getTracks().forEach(track => track.stop());
      return Promise.resolve();
    }
  }

  navigator.mozCameras = {
    getListOfCameras: () => ['back', 'front'],

    async getCamera(name, options) {
      const stream = await media.getUserMedia({
        video: {
          facingMode: { ideal: name === 'front' ? 'user' : 'environment' },
          width: { ideal: 1920 }, height: { ideal: 1080 }
        }
      });
      const camera = new CameraControl(stream, name);
      return { camera, configuration: camera._configuration(options) };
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
