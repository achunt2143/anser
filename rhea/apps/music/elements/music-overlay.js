(function(window) {
'use strict';

var proto = Object.create(HTMLElement.prototype);

proto.createdCallback = function() {
  var buttons = document.createDocumentFragment();
  [].forEach.call(this.querySelectorAll('button'), (button) => {
    buttons.appendChild(button);
  });

  var shadowRoot = this.createShadowRoot();
  shadowRoot.innerHTML =
`<style>
  #heading:empty,
  #message:empty,
  #menu:empty {
    display: none;
  }
  #container {
    background-color: var(--rh-bg, #101114);
    display: flex;
    flex-flow: column nowrap;
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    z-index: 9999;
    overflow: hidden;
    -moz-user-select: none;
  }
  #content {
    box-sizing: border-box;
    display: flex;
    flex-flow: column nowrap;
    align-items: center;
    justify-content: center;
    flex: 1 0 auto;
    padding: 1rem 3.6rem 7rem;
    text-align: center;
    width: 100%;
    max-height: 100%;
    overflow-y: auto;
    vertical-align: middle;
    word-wrap: break-word;
  }
  #content::before {
    content: '';
    width: 7.2rem;
    height: 7.2rem;
    margin-bottom: 1.6rem;
    background: url('/rhea/skin/icons/music.svg') center / 100% no-repeat;
  }
  #heading {
    color: var(--rh-text, #fff);
    font-size: 1.9rem;
    font-weight: 650;
    line-height: 1.3;
    margin: 0;
    padding: 0;
  }
  #message {
    color: var(--rh-text-2, #a3a5b0);
    font-size: 1.5rem;
    font-weight: 400;
    line-height: 1.45;
    margin: 0.6rem 0 0;
    padding: 0;
  }
  #heading:empty + #message {
    border: none;
    padding: 0;
  }
  #menu {
    box-sizing: border-box;
    display: flex;
    flex-flow: row nowrap;
    flex: 0 0 auto;
    margin: 0;
    padding: 1.5rem;
    width: 100%;
  }
  #menu > button {
    background: var(--rh-fill, #333);
    border: none;
    border-radius: 2.4rem;
    color: var(--rh-text, #fff);
    outline: none;
    font-family: inherit;
    font-size: 1.6rem;
    font-weight: 600;
    line-height: 4.8rem;
    box-sizing: border-box;
    flex: 1 1 auto;
    padding: 0 0.2rem;
    height: 4.8rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: background 200ms 280ms, color 200ms 280ms;
  }
  #menu > button:active {
    background: #00aacc;
    color: #fff;
    transition: none;
  }
  #menu > button.primary {
    background: var(--rh-accent, #9dabff);
    color: var(--rh-on-accent, #101114);
  }
  #menu > button.danger {
    background: #e51e1e;
    color: #fff;
  }
  #menu > button.primary:active {
    background: #006579;
    color: #c8c8c8;
  }
  #menu > button.danger:active {
    background: #730f0f;
    color: #c8c8c8;
  }
  #menu > button[disabled] {
    background: #565656;
    color: rgba(255, 255, 255, 0.4);
    pointer-events: none;
  }
  #menu > button.primary[disabled] {
    background: #006579;
  }
  #menu > button.danger[disabled] {
    background: #730f0f;
  }
  #menu > button + button {
    margin-left: 1rem;
  }
</style>
<form id="container" role="dialog">
  <section id="content">
    <h1 id="heading"></h1>
    <p id="message"></p>
  </section>
  <menu id="menu"></menu>
</form>`;

  var $id = shadowRoot.getElementById.bind(shadowRoot);

  this.els = {
    container: $id('container'),
    content:   $id('content'),
    heading:   $id('heading'),
    message:   $id('message'),
    menu:      $id('menu')
  };

  this.els.menu.appendChild(buttons);

  this.els.menu.addEventListener('click', (evt) => {
    var button = evt.target.closest('button[data-action]');
    if (button) {
      this.dispatchEvent(new CustomEvent('action', {
        detail: button.dataset.action
      }));
    }
  });

  this.els.heading.textContent = this.getAttribute('heading');
  this.els.message.textContent = this.getAttribute('message');

  this.els.heading.dataset.l10nId = this.getAttribute('heading-l10n-id');
  this.els.message.dataset.l10nId = this.getAttribute('message-l10n-id');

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

proto.attributeChangedCallback = function(attr, oldVal, newVal) {
  switch (attr) {
    case 'heading':
      this.els.heading.textContent = newVal;
      break;
    case 'message':
      this.els.message.textContent = newVal;
      break;
    case 'heading-l10n-id':
      this.els.heading.dataset.l10nId = newVal;
      this.onDOMRetranslated();
      break;
    case 'message-l10n-id':
      this.els.message.dataset.l10nId = newVal;
      this.onDOMRetranslated();
      break;
  }
};

proto.addActionButton = function(title, action, className = '') {
  var button = document.createElement('button');
  button.type = 'button';
  button.textContent = title;
  button.dataset.action = action;
  button.className = className;

  this.els.menu.appendChild(button);
};

proto.removeActionButton = function(action) {
  var buttons = this.els.menu.querySelectorAll(`[data-action="${action}"]`);

  [].forEach.call(buttons, button => this.els.menu.removeChild(button));
};

['heading', 'message'].forEach((prop) => {
  Object.defineProperty(proto, prop, {
    get: function() {
      return this.getAttribute(prop);
    },

    set: function(value) {
      this.setAttribute(prop, value || '');
    }
  });
});

try {
  window.MusicOverlay = document.registerElement('music-overlay', {
    prototype: proto
  });
} catch (e) {
  if (e.name !== 'NotSupportedError') {
    throw e;
  }
}

})(window);
