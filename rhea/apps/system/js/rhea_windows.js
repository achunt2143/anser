/* global applications, AppWindow, ChromeUtils, Ci, Service, Services */
'use strict';

/**
 * Other programs' windows, when Rhea is the shell of a display server.
 *
 * Rhea's own apps are pages in its own engine. A program of its own (a second
 * Vela, a terminal, anything that speaks Wayland) has a window that belongs to
 * the display server: Evo, from Pyxis. This makes such a program an app like
 * any other in Rhea. It opens with the same movement, stands in the task view,
 * is closed by swiping its card away, and Home leaves it.
 *
 * Rhea draws a picture of the program where its window belongs. The real
 * window lies on top of that picture whenever nothing of Rhea's is in front:
 * no tray, no task view, no lock screen. Evo is asked for all of it over
 * Pyxis's message bus, Echo.
 *
 * Only when Rhea is started as the shell (RHEA_IS_SHELL=1). In a window on
 * somebody's desktop it must leave the other windows alone.
 */
window.addEventListener('load', function() {
  if (Services.env.get('RHEA_IS_SHELL') !== '1') {
    return;
  }

  const { PyxisEcho } = ChromeUtils.importESModule(
    'resource://gre/actors/PyxisBridgeParent.sys.mjs'
  );

  // What Rhea itself is called there: Evo gives its shell this name.
  const OWN_NAMES = ['org.pyxis.bloom', 'org.anser.rhea'];
  // How long a picture may take before the window goes without a new one.
  const PICTURE_TIMEOUT = 300;
  // How long a program has to close before Rhea looks whether it did.
  const CLOSE_TIMEOUT = 3000;

  const evo = (method, params) => PyxisEcho.call('evo', method, params || {});
  const quietly = promise => promise.catch(e =>
    console.warn('rhea_windows:', e.message || e));

  /** One entry per program: its windows, and the app that stands for it. */
  const programs = new Map();
  /** Things of Rhea's that lie over the open app. */
  const covers = new Set();

  const programOf = id =>
    [...programs.values()].find(program => program.ids.has(id));

  // ---- The app that stands for a program ---------------------------------

  /** What stands where another app has its page. */
  function createFrame(program) {
    const frame = document.createElement('div');
    frame.className = 'rh-window';
    const nothing = () => {};
    const failed = () => {
      const request = {};
      setTimeout(() => request.onerror && request.onerror({ target: request }));
      return request;
    };
    Object.assign(frame, {
      setVisible: nothing,
      setActive: nothing,
      setNFCFocus: nothing,
      sendTouchEvent: nothing,
      stop: nothing,
      reload: nothing,
      goBack: nothing,
      goForward: nothing,
      getCanGoBack: failed,
      getCanGoForward: failed,
      addNextPaintListener: callback => setTimeout(callback),
      removeNextPaintListener: nothing,
      focus: () => update(),
      blur: nothing
    });
    return frame;
  }

  function createApp(program) {
    const url = `evo://window-${program.key}/`;
    const app = Object.create(AppWindow.prototype);
    app.getScreenshot = function(callback) {
      takePicture(program).then(() => callback && callback(this._screenshotBlob));
    };
    app.getSiteIconUrl = () => fetch(program.icon)
      .then(response => response.blob())
      .then(blob => ({ blob, originalUrl: program.icon }));
    AppWindow.call(app, {
      url,
      origin: url,
      manifestURL: url + 'manifest.webapp',
      manifest: { name: program.name },
      iframe: createFrame(program),
      oop: false
    });
    // It has nothing to load, and something to show.
    app.loaded = true;
    app._hasPicture = true;
    return app;
  }

  /** The program's picture: under its window, and on its card. */
  function takePicture(program) {
    const app = program.app;
    const ids = [...program.ids];
    const id = ids[ids.length - 1];
    const taken = evo('GetWindowThumbnails', {
      window_ids: [id],
      max_width: Math.round(window.innerWidth * window.devicePixelRatio),
      max_height: Math.round(window.innerHeight * window.devicePixelRatio)
    }).then(async answer => {
      const picture = (answer.thumbnails || []).find(t => t.window_id === id);
      if (picture && app.iframe) {
        app._screenshotBlob = await (await fetch(picture.data)).blob();
        app.iframe.style.backgroundImage = `url("${picture.data}")`;
      }
    });
    return Promise.race([
      quietly(taken),
      new Promise(resolve => setTimeout(resolve, PICTURE_TIMEOUT))
    ]);
  }

  // ---- When the real window is there -------------------------------------

  function belongsInFront(program) {
    const app = program.app;
    const top = Service.query('getTopMostUI');
    // The task view signs off late. Until an app opens from it, it is a cover.
    if (covers.size || !app.isActive() || !top ||
        !['AppWindowManager', 'TaskManager'].includes(top.name)) {
      return false;
    }
    // It comes when the opening movement of its picture has ended.
    return program.shown || !app.isTransitioning();
  }

  function update() {
    programs.forEach(program => {
      const shown = belongsInFront(program);
      if (shown === program.shown) {
        return;
      }
      program.shown = shown;
      if (shown) {
        program.ids.forEach(id =>
          quietly(evo('RestoreWindow', { window_id: id })));
      } else {
        takePicture(program).then(() => {
          if (!program.shown) {
            program.ids.forEach(id =>
              quietly(evo('MinimizeWindow', { window_id: id })));
          }
        });
      }
    });
  }

  // ---- What the display server says --------------------------------------

  /**
   * A Pyxis app has a name and an icon, which the engine knows (RheaBus reads
   * them for Home). Others have what their window says.
   */
  function describe(info) {
    const id = info.app_id || '';
    const { manifest } = applications.getByManifestURL(
      `pyxis://${id}/manifest.webapp`) || {};
    return {
      name: (manifest && manifest.name) || info.title_label ||
        id.split('.').pop() || 'Window',
      icon: (manifest && Object.values(manifest.icons || {})[0]) ||
        'style/icons/system_126.png'
    };
  }

  function added(info, open) {
    const key = info.app_id || String(info.window_id);
    if (OWN_NAMES.includes(info.app_id) || programOf(info.window_id)) {
      return;
    }
    // A second window (a dialog) belongs to the program that is there already.
    const known = programs.get(key);
    if (known) {
      known.ids.add(info.window_id);
      return;
    }
    const program = {
      key,
      ids: new Set([info.window_id]),
      shown: !info.minimized,
      app: null,
      ...describe(info)
    };
    programs.set(key, program);
    program.app = createApp(program);
    if (open && !covers.has('welcome')) {
      program.app.requestOpen();
    } else {
      update();
    }
  }

  function removed(id) {
    const program = programOf(id);
    if (!program) {
      return;
    }
    program.ids.delete(id);
    if (!program.ids.size) {
      programs.delete(program.key);
      if (!program.app.isDead()) {
        program.app.kill();
      }
    }
  }

  // Windows that were announced, but are not in Evo's list yet, or have not
  // said yet whose they are. Both follow within a moment.
  const expected = new Set();
  let laterTimer = null;
  /** Look again in a moment, and open what is new. */
  function later(delay) {
    clearTimeout(laterTimer);
    laterTimer = setTimeout(() => quietly(sync(true)), delay);
  }

  /** Compare with what is really there. */
  async function sync(open) {
    const { windows = [] } = await evo('ListWindows');
    const there = new Set(windows.map(info => info.window_id));
    programs.forEach(program => [...program.ids].forEach(id => {
      if (!there.has(id)) {
        removed(id);
      }
    }));
    for (const info of windows) {
      if (info.app_id === 'unknown') {
        expected.add(info.window_id);
        continue;
      }
      const opens = open || info.focused || expected.has(info.window_id);
      expected.delete(info.window_id);
      added(info, opens);
    }
    if (expected.size) {
      later(150);
    }
  }

  PyxisEcho.listen((service, event, body) => {
    if (service !== 'evo' || !body) {
      return;
    }
    const program = programOf(body.window_id);
    switch (event) {
      case 'WindowCreated':
        expected.add(body.window_id);
        later(50);
        break;
      case 'WindowClosed':
        expected.delete(body.window_id);
        removed(body.window_id);
        break;
      case 'WindowMinimized':
        if (!program) {
          break;
        }
        if (body.minimized && program.shown) {
          // The program put itself away.
          program.shown = false;
          program.app.requestClose();
        } else if (!body.minimized && !program.shown) {
          // Someone called it back.
          program.shown = true;
          program.app.requestOpen();
        }
        break;
    }
  });

  // ---- What happens in Rhea ----------------------------------------------

  let soonTimer = null;
  /** Several of these come at once, and only after the last one it is true. */
  function soon() {
    clearTimeout(soonTimer);
    soonTimer = setTimeout(update);
  }

  ['hierarchychanged', 'hierarchytopmostwindowchanged', 'appopened',
   'appopening', 'appclosing', 'appclosed', 'homescreenopening',
   'homescreenopened'
  ].forEach(type => window.addEventListener(type, soon));

  function cover(name, starts, ends) {
    starts.forEach(type => window.addEventListener(type, () => {
      covers.add(name);
      soon();
    }));
    ends.forEach(type => window.addEventListener(type, () => {
      covers.delete(name);
      soon();
    }));
  }
  cover('tray', ['utilitytraywillshow'], ['utilitytrayhide']);
  cover('cards', ['cardviewbeforeshow'],
    ['cardviewclosed', 'appopened', 'homescreenopened']);

  // The first start: nothing goes over the welcome screens.
  if (!Service.query('FtuLauncher.isFinished')) {
    covers.add('welcome');
  }
  cover('welcome', [], ['ftudone', 'ftuskip']);

  // A card swiped away: the program is asked to close.
  window.addEventListener('appterminated', event => {
    const program = [...programs.values()].find(p => p.app === event.detail);
    if (!program) {
      return;
    }
    programs.delete(program.key);
    program.ids.forEach(id =>
      quietly(evo('CloseWindow', { window_id: id })));
    // It may have a question first ("save?"). Then it comes back.
    later(CLOSE_TIMEOUT);
  });

  // ---- The room between Rhea's bars ---------------------------------------

  function sendRoom() {
    const base = window.docShell.treeOwner
      .QueryInterface(Ci.nsIInterfaceRequestor)
      .getInterface(Ci.nsIBaseWindow);
    const scale = window.devicePixelRatio / base.devicePixelsPerDesktopPixel;
    const bar = document.getElementById('statusbar');
    return evo('SetWorkArea', {
      top: Math.round(bar.getBoundingClientRect().height * scale),
      bottom: Math.round(
        (Service.query('SoftwareButtonManager.height') || 0) * scale),
      left: 0,
      right: 0,
      // Every window takes all of it, and has no title bar.
      fill: true
    });
  }
  // The Home bar says that it changed just before it knows its new height.
  ['system-resize', 'software-button-enabled', 'software-button-disabled'
  ].forEach(type => window.addEventListener(type, () =>
    setTimeout(() => quietly(sendRoom()))));

  // For tests, and for looking into it by hand.
  window.RheaWindows = { programs, covers, update, sync };

  // ---- Start --------------------------------------------------------------

  let started = false;
  async function start() {
    if (started) {
      return;
    }
    started = true;
    try {
      await sendRoom();
      await sync(false);
    } catch (e) {
      // Echo or Evo is not there yet.
      started = false;
      setTimeout(start, 2000);
    }
  }
  if (Service.query('getHomescreen')) {
    start();
  } else {
    // Home comes first, or on the very first start the welcome screens.
    ['homescreenopened', 'appopened'].forEach(type =>
      window.addEventListener(type, start, { once: true }));
  }
});
