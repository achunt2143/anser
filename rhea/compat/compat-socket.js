/* The old API for network sockets (navigator.mozTCPSocket), for apps whose
 * manifest asks for "tcp-socket": E-Mail. Loaded after compat.js. The sockets
 * themselves are in the engine (RheaSockets.sys.mjs). */
(function(win) {
  'use strict';

  const { bus, call, handlers, fire, define, messageHooks } =
    win.__rheaCompat || {};
  if (!bus || navigator.mozTCPSocket) {
    return;
  }

  const FULL = 64 * 1024; // more than this on its way: better wait for "drain"
  const sockets = new Map(); // the engine's number -> TCPSocket
  // Messages about a socket whose number is not here yet.
  const early = new Map();

  class TCPSocket extends EventTarget {
    constructor(host, port, { useSecureTransport, binaryType } = {}) {
      super();
      Object.assign(this, { host, port, ssl: !!useSecureTransport,
        binaryType: binaryType || 'string', readyState: 'connecting',
        bufferedAmount: 0 });
      this._id = call('socket.open', { host, port, secure: this.ssl })
        .then(id => {
          sockets.set(id, this);
          const missed = early.get(id) || [];
          early.delete(id);
          missed.forEach(message => this._heard(message));
          return id;
        });
      this._id.catch(error => {
        this._heard({ what: 'error', name: 'NetworkError',
          message: error.message });
        this._heard({ what: 'close' });
      });
    }

    _do(op, args) {
      return this._id.then(id => call(op, { id, ...args }));
    }

    send(data, offset = 0, length = undefined) {
      if (this.readyState === 'closing' || this.readyState === 'closed') {
        return false;
      }
      if (typeof data === 'string') {
        data = Uint8Array.from(data, c => c.charCodeAt(0)).buffer;
      }
      const bytes = data.slice(offset,
        length === undefined ? undefined : offset + length);
      this.bufferedAmount += bytes.byteLength;
      this._do('socket.send', { data: bytes }).then(full => {
        // Otherwise "drain" comes when all of it is on its way.
        if (!full) {
          this._sent(bytes.byteLength);
        }
      }, () => {});
      return this.bufferedAmount < FULL;
    }

    _sent(length) {
      this.bufferedAmount = Math.max(0, this.bufferedAmount - length);
      if (!this.bufferedAmount && this.readyState === 'open') {
        fire(this, 'drain');
      }
    }

    upgradeToSecure() {
      this.ssl = true;
      this._do('socket.secure').catch(() => {});
    }

    close() {
      if (this.readyState !== 'closed') {
        this.readyState = 'closing';
        this._do('socket.close').catch(() => {});
      }
    }

    _heard({ what, data, name, message }) {
      if (what === 'open') {
        this.readyState = 'open';
        fire(this, 'open');
      } else if (what === 'data') {
        fire(this, 'data', { data: this.binaryType === 'arraybuffer' ? data :
          new TextDecoder('latin1').decode(data) });
      } else if (what === 'drain') {
        this._sent(this.bufferedAmount);
      } else if (what === 'error') {
        // Gaia looks for the name in the event's data.
        fire(this, 'error', { name, message,
          data: { name, message, type: '' } });
      } else if (what === 'close' && this.readyState !== 'closed') {
        this.readyState = 'closed';
        this._id.then(id => sockets.delete(id), () => {});
        fire(this, 'close');
      }
    }
  }
  handlers(TCPSocket.prototype, 'open', 'data', 'drain', 'error', 'close');

  messageHooks.set('socket', message => {
    const socket = sockets.get(message.id);
    if (socket) {
      socket._heard(message);
    } else {
      early.set(message.id, [...early.get(message.id) || [], message]);
    }
  });

  define(navigator, 'mozTCPSocket', {
    open: (host, port, options) => new TCPSocket(host, port, options)
  });
})(window);
