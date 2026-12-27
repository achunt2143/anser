(function(window) {
'use strict';

const REPEAT_VALUES = ['off', 'list', 'song'];
const SHUFFLE_VALUES = ['off', 'on'];

var proto = Object.create(HTMLElement.prototype);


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
    display: flex;
    flex-flow: column nowrap;
    align-items: center;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    padding-top: 3rem;
    overflow: hidden;
    background: none;
    color: var(--rh-text, #fff);
    -moz-user-select: none;
  }
  #cover {
    position: relative;
    flex: none;
    width: min(31.6rem, 100vw - 6rem, 100vh - 34rem);
    aspect-ratio: 1;
    touch-action: none;
  }
  #cover > img {
    position: absolute;
    inset: 8%;
    width: 84%;
    height: 84%;
    border-radius: 50%;
    background-color: #26313a;
    object-fit: cover;
  }
  #cover > img[data-layer="front"] {
    opacity: 0;
    visibility: hidden;
    transition: opacity 150ms linear, visibility 0s linear 150ms;
  }
  #cover > img[data-layer="front"].active {
    opacity: 1;
    visibility: visible;
    transition-delay: 0s, 0s;
  }
  #ring {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    fill: none;
  }
  #ring .track { stroke: var(--rh-line, #3a4750); stroke-width: 2; }
  #ring .played { stroke: var(--rh-accent, #ff62be); stroke-width: 3.4; }
  #ring .knob { fill: #fff; }
  #caption-text {
    box-sizing: border-box;
    width: 100%;
    margin-top: 2.2rem;
    padding: 0 2.4rem;
    text-align: center;
  }
  #song,
  #artist,
  #album {
    margin: 0;
    overflow: hidden;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  #song {
    font-size: 3.6rem;
    font-style: italic;
    font-weight: 300;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  #artist, #album {
    display: inline;
    color: var(--rh-text-2, #b4c0c7);
    font-size: 1.8rem;
    line-height: 1.5;
  }
  #album:not(:empty)::before { content: " \\2013  "; }
  #names { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #controls {
    display: flex;
    flex-flow: row nowrap;
    align-items: center;
    width: 100%;
    height: 5.6rem;
    margin-top: auto;
    border-top: 0.1rem solid var(--rh-line, #3a4750);
  }
  #controls button {
    flex: 0 0 auto;
    width: 6rem;
    height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
    color: #fff;
  }
  #controls button:active { background: rgba(255, 255, 255, 0.14); }
  #controls button:disabled,
  #controls button[data-value="off"] { color: #8b9aa3; }
  #controls button:not([data-value="off"])[data-value] { color: var(--rh-accent, #ff62be); }
  #controls button[data-icon="repeat"][data-value="song"]:before { content: 'repeat-once'; }
  #rating { flex: 1 0 auto; height: 100%; }
</style>
<div id="container">
  <div id="cover">
    <img data-layer="back">
    <img data-layer="front" class="active">
    <svg id="ring" viewBox="0 0 100 100" aria-hidden="true">
      <circle class="track" cx="50" cy="50" r="48"/>
      <path class="played"/>
      <circle class="knob" r="3.6" cx="50" cy="2"/>
    </svg>
  </div>
  <div id="caption-text">
    <h1 id="song"></h1>
    <div id="names"><h2 id="artist"></h2><h2 id="album"></h2></div>
  </div>
  <div id="controls">
    <button type="button"
        data-action="repeat"
        data-icon="repeat"
        data-l10n-id="repeat-off">
    </button>
    <button type="button"
        data-action="shuffle"
        data-icon="shuffle"
        data-l10n-id="shuffle-toggle">
    </button>
    <music-rating id="rating"></music-rating>
    <button type="button"
        data-action="share"
        data-icon="share"
        data-l10n-id="share-song">
    </button>
  </div>
</div>`;

  var $ = shadowRoot.querySelector.bind(shadowRoot);

  this.els = {
    container:  $('#container'),
    backImage:  $('img[data-layer="back"]'),
    frontImage: $('img[data-layer="front"]'),
    cover:      $('#cover'),
    played:     $('#ring .played'),
    knob:       $('#ring .knob'),
    song:       $('#song'),
    artist:     $('#artist'),
    album:      $('#album'),
    share:      $('[data-action="share"]'),
    repeat:     $('[data-action="repeat"]'),
    shuffle:    $('[data-action="shuffle"]'),
    rating:     $('#rating')
  };

  var onImageLoad = (evt) => {
    var newActiveImage = evt.target;
    window.requestAnimationFrame(() => {
      if (newActiveImage.classList.contains('active')) {
        return;
      }

      var oldActiveImage = this.els.container.querySelector('img.active');
      newActiveImage.classList.add('active');
      oldActiveImage.classList.remove('active');
    });
  };

  [].forEach.call(this.els.container.querySelectorAll('img'), (img) => {
    img.addEventListener('load', onImageLoad);
  });

  this.els.container.addEventListener('transitionend', (evt) => {
    if (!evt.target.matches('img:not(.active)')) {
      return;
    }

    var oldActiveImage = evt.target;
    oldActiveImage.removeAttribute('src');
  });

  this.els.container.addEventListener('click', (evt) => {
    var button = evt.target.closest('button');
    if (!button) {
      return;
    }

    var action = button.dataset.action;
    switch (action) {
      case 'repeat':
        this.nextRepeat();
        break;
      case 'shuffle':
        this.nextShuffle();
        break;
    }

    this.dispatchEvent(new CustomEvent(action));
  });

  this.els.rating.addEventListener('change', (evt) => {
    this.dispatchEvent(new CustomEvent('ratingchange', {
      detail: evt.detail
    }));
  });

  this.onDOMRetranslated = () => {
    document.l10n.translateFragment(shadowRoot);
  };

  this.repeat = this.getAttribute('repeat');
  this.shuffle = this.getAttribute('shuffle');

  // Rhea: the ring shows how far the song has played. Dragging it seeks.
  var seekTo = (evt) => {
    var box = this.els.cover.getBoundingClientRect();
    var angle = Math.atan2(evt.clientX - box.left - box.width / 2,
      box.top + box.height / 2 - evt.clientY) / (2 * Math.PI);
    this._seeking = true;
    this.drawProgress((angle + 1) % 1);
    this.dispatchEvent(new CustomEvent('ringmove', {
      detail: { progress: this._drawn }
    }));
  };

  this.els.cover.addEventListener('pointerdown', (evt) => {
    var box = this.els.cover.getBoundingClientRect();
    var distance = Math.hypot(evt.clientX - box.left - box.width / 2,
      evt.clientY - box.top - box.height / 2) / (box.width / 2);
    if (distance < 0.8 || distance > 1.15) {
      return;
    }
    this.els.cover.setPointerCapture(evt.pointerId);
    this.els.cover.addEventListener('pointermove', seekTo);
    seekTo(evt);
  });

  ['pointerup', 'pointercancel'].forEach((type) => {
    this.els.cover.addEventListener(type, () => {
      if (!this._seeking) {
        return;
      }
      this.els.cover.removeEventListener('pointermove', seekTo);
      this._seeking = false;
      this.dispatchEvent(new CustomEvent('ringseek', {
        detail: { progress: this._drawn }
      }));
    });
  });

  this.progress = 0;
};

proto.attachedCallback = function() {
  document.addEventListener('DOMRetranslated', this.onDOMRetranslated);
  this.onDOMRetranslated();
};

proto.detachedCallback = function() {
  document.removeEventListener('DOMRetranslated', this.onDOMRetranslated);
};

proto.attributeChangedCallback = function(attr, oldVal, newVal) {
  switch (attr) {
    case 'song':
      this.els.song.textContent = newVal;
      break;
    case 'artist':
      this.els.artist.textContent = newVal;
      break;
    case 'album':
      this.els.album.textContent = newVal;
      break;
    case 'repeat':
      this.els.repeat.dataset.value =
        REPEAT_VALUES.indexOf(newVal) !== -1 ? newVal : REPEAT_VALUES[0];
      break;
    case 'shuffle':
      this.els.shuffle.dataset.value =
        SHUFFLE_VALUES.indexOf(newVal) !== -1 ? newVal : SHUFFLE_VALUES[0];
      break;
    case 'src':
      this.els.container.querySelector('img:not(.active)').src = newVal;
      break;
  }
};

proto.nextRepeat = function() {
  this.repeat = REPEAT_VALUES[REPEAT_VALUES.indexOf(this.repeat) + 1];
};

proto.nextShuffle = function() {
  this.shuffle = SHUFFLE_VALUES[SHUFFLE_VALUES.indexOf(this.shuffle) + 1];
};

['song', 'artist', 'album', 'src'].forEach(function(prop) {
  Object.defineProperty(proto, prop, {
    get: function() {
      return this.getAttribute(prop);
    },

    set: function(value) {
      this.setAttribute(prop, value || '');
    }
  });
});

Object.defineProperty(proto, 'repeat', {
  get: function() {
    return this.getAttribute('repeat') || REPEAT_VALUES[0];
  },

  set: function(value) {
    value = REPEAT_VALUES.indexOf(value) !== -1 ? value : REPEAT_VALUES[0];
    this.setAttribute('repeat', value);

    this.els.repeat.dataset.l10nId = 'repeat-' + value;

    this.onDOMRetranslated();
  }
});

Object.defineProperty(proto, 'shuffle', {
  get: function() {
    return this.getAttribute('shuffle') || SHUFFLE_VALUES[0];
  },

  set: function(value) {
    value = SHUFFLE_VALUES.indexOf(value) !== -1 ? value : SHUFFLE_VALUES[0];
    this.setAttribute('shuffle', value);
  }
});

proto.drawProgress = function(value) {
  // A full circle would start and end on the same point and vanish.
  this._drawn = Math.min(Math.max(value || 0, 0), 0.9999);
  var angle = this._drawn * 2 * Math.PI;
  var x = (50 + 48 * Math.sin(angle)).toFixed(2);
  var y = (50 - 48 * Math.cos(angle)).toFixed(2);
  this.els.played.setAttribute('d',
    `M50 2A48 48 0 ${angle > Math.PI ? 1 : 0} 1 ${x} ${y}`);
  this.els.knob.setAttribute('cx', x);
  this.els.knob.setAttribute('cy', y);
};

Object.defineProperty(proto, 'progress', {
  get: function() {
    return this._drawn;
  },

  set: function(value) {
    if (!this._seeking) {
      this.drawProgress(value);
    }
  }
});

try {
  window.MusicArtwork = document.registerElement('music-artwork', {
    prototype: proto
  });
} catch (e) {
  if (e.name !== 'NotSupportedError') {
    throw e;
  }
}

})(window);
