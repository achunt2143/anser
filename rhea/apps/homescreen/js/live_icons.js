'use strict';

(function(exports) {

  /**
   * Icons that show the present: Calendar has today's date on its page, and
   * the hands of Clock point to the time. Both are drawings of the skin, in
   * which the parts that change carry a data-live attribute.
   */
  const DRAWINGS = {
    calendar: 'rhea/skin/icons/calendar.svg',
    clock: 'rhea/skin/icons/clock.svg'
  };

  // The same edge and shadow that gaia-app-icon gives to other icons.
  const PADDING = 2;
  const SHADOW_COLOR = 'rgba(0, 0, 0, 0.2)';

  function LiveIcons(onPainted) {
    this.icons = new Map();
    this.drawings = {};
    this.onPainted = onPainted;
  }

  LiveIcons.prototype = {
    nameOf: function(icon) {
      var url = icon.app && icon.app.manifestURL;
      var name = url ? new URL(url).hostname.split('.')[0] : '';
      return Object.hasOwn(DRAWINGS, name) ? name : '';
    },

    /**
     * Draw an icon that is a live one. Returns whether it is.
     */
    paint: function(icon) {
      var name = this.nameOf(icon);
      if (!name) {
        return false;
      }
      this.icons.set(name, icon);
      this.draw(name, new Date());
      return true;
    },

    /**
     * Called every minute while Home is visible.
     */
    update: function(now) {
      for (var name of this.icons.keys()) {
        this.draw(name, now);
      }
    },

    stateOf: function(name, now) {
      return name === 'clock' ? now.getHours() % 12 * 60 + now.getMinutes() :
        now.getDate();
    },

    draw: function(name, now) {
      var icon = this.icons.get(name);
      var state = `${this.stateOf(name, now)}/${icon.size}`;
      if (icon.isConnected && icon.liveState === state && icon.pictureURL) {
        return;
      }
      icon.liveState = state;

      this.load(name).then(source => {
        var svg = new DOMParser().parseFromString(source, 'image/svg+xml');
        var part = key => svg.querySelector(`[data-live="${key}"]`);
        if (name === 'clock') {
          var turn = (key, angle) =>
            part(key).setAttribute('transform', `rotate(${angle} 48 48)`);
          turn('hour', now.getHours() % 12 * 30 + now.getMinutes() / 2);
          turn('minute', now.getMinutes() * 6);
          // It never moves by itself, so it only keeps clear of the others.
          turn('second', now.getMinutes() * 6 + 150);
        } else {
          part('date').textContent = now.getDate();
        }
        return this.toPicture(new XMLSerializer().serializeToString(svg),
          icon.size * window.devicePixelRatio);
      }).then(blob => {
        icon.icon = blob;
      }).catch(e => {
        console.error(`Could not draw the ${name} icon`, e);
        icon.refresh();
      });
    },

    load: function(name) {
      return this.drawings[name] || (this.drawings[name] =
        fetch(DRAWINGS[name]).then(response => response.text()));
    },

    toPicture: function(source, size) {
      return new Promise((resolve, reject) => {
        var image = new Image();
        image.onerror = reject;
        image.onload = () => {
          var canvas = document.createElement('canvas');
          canvas.width = canvas.height = size;
          var padding = PADDING * window.devicePixelRatio;
          var context = canvas.getContext('2d');
          context.shadowColor = SHADOW_COLOR;
          context.shadowBlur = context.shadowOffsetX =
            context.shadowOffsetY = 1;
          context.drawImage(image, padding, padding,
            size - padding * 2, size - padding * 2);
          canvas.toBlob(resolve);
        };
        image.src = URL.createObjectURL(
          new Blob([source], { type: 'image/svg+xml' }));
      });
    }
  };

  exports.LiveIcons = LiveIcons;

}(window));
