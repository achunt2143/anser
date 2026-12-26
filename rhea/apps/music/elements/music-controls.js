(function(window) {
'use strict';

var proto = Object.create(HTMLElement.prototype);

var isTouch = 'ontouchstart' in window;

proto.createdCallback = function() {
  var shadowRoot = this.createShadowRoot();
  shadowRoot.innerHTML =
`<style>
  [data-icon]:before { /* Copied from /components/gaia-icons/gaia-icons.css */
    font-family: "gaia-icons";
    content: attr(data-icon);
    display: inline-block;
    font-weight: 500;
    font-style: normal;
    text-decoration: inherit;
    text-transform: none;
    text-rendering: optimizeLegibility;
    font-size: 30px;
    -webkit-font-smoothing: antialiased;
  }
  #container {
    direction: ltr;
    display: flex;
    flex-flow: row nowrap;
    align-items: center;
    justify-content: center;
    gap: 4rem;
    width: 100%;
    height: 10.4rem;
    -moz-user-select: none;
  }
  #container > button {
    flex: none;
    width: 6.4rem;
    height: 6.4rem;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: #fff;
  }
  #container > button:active { background: rgba(255, 255, 255, 0.18); }
  #container > button:disabled { opacity: 0.4; }
  #container > #toggle {
    width: 8.8rem;
    height: 8.8rem;
    background: #fff;
    color: #1a2126;
  }
  #container > #toggle:active { background: #ffd3ec; }
  #container > #toggle:before { font-size: 44px; line-height: 8.8rem; }
</style>
<div id="container">
  <button type="button" id="previous"
      data-icon="skip-back"
      data-l10n-id="playbackPrevious">
  </button>
  <button type="button" id="toggle"
      data-icon="play"
      data-l10n-id="playbackPlay">
  </button>
  <button type="button" id="next"
      data-icon="skip-forward"
      data-l10n-id="playbackNext">
  </button>
</div>`;

  var $id = shadowRoot.getElementById.bind(shadowRoot);

  this.els = {
    container: $id('container'),
    previous:  $id('previous'),
    toggle:    $id('toggle'),
    next:      $id('next')
  };

  var seeking = false;

  this.els.container.addEventListener('contextmenu', (evt) => {
    evt.preventDefault();

    if (seeking) {
      return;
    }

    var button = evt.target.closest('button');
    if (button.id === 'previous' || button.id === 'next') {
      seeking = true;

      this.dispatchEvent(new CustomEvent('startseek', {
        detail: { reverse: button.id === 'previous' }
      }));
    }
  });

  this.els.container.addEventListener(isTouch ? 'touchend' : 'mouseup',
    (evt) => {
      if (seeking) {
        evt.preventDefault();

        this.dispatchEvent(new CustomEvent('stopseek'));
        seeking = false;
      }
    }
  );

  this.els.container.addEventListener('click', (evt) => {
    var button = evt.target.closest('button');
    switch (button.id) {
      case 'previous':
      case 'next':
        this.dispatchEvent(new CustomEvent(button.id));
        break;
      case 'toggle':
        this.paused = !this.paused;
        this.dispatchEvent(new CustomEvent(this.paused ? 'pause' : 'play'));
        break;
    }
  });

  this.onDOMRetranslated = () => {
    document.l10n.translateFragment(shadowRoot);
  };
};

proto.attachedCallback = function() {
  document.addEventListener('DOMRetranslated', this.onDOMRetranslated);
  this.onDOMRetranslated();
};

proto.detachedCallback = function() {
  document.removeEventListener('DOMRetranslated', this.onDOMRetranslated);
};

Object.defineProperty(proto, 'paused', {
  get: function() {
    return this.els.toggle.dataset.icon !== 'pause';
  },

  set: function(value) {
    var paused = !!value;
    if (paused === this.paused) {
      return;
    }

    this.els.toggle.dataset.icon   = paused ? 'play' : 'pause';
    this.els.toggle.dataset.l10nId = paused ? 'playbackPlay' : 'playbackPause';

    this.onDOMRetranslated();
  }
});

try {
  window.MusicControls = document.registerElement('music-controls', {
    prototype: proto
  });
} catch (e) {
  if (e.name !== 'NotSupportedError') {
    throw e;
  }
}

})(window);
