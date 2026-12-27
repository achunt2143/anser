/**
 * PageTransitions provides transition functions used when navigating panels.
 *
 * @module PageTransitions
 */
define(function() {
  'use strict';

  var _sendPanelReady = function _send_panel_ready(oldPanelHash, newPanelHash) {
    var detail = {
      previous: oldPanelHash,
      current: newPanelHash
    };
    var event = new CustomEvent('panelready', {detail: detail});
    window.dispatchEvent(event);
  };

  /**
   * A hidden panel has nothing drawn yet. If it slid in at once, the first
   * frames would be white and the slide would start twice. So it is drawn
   * beside the screen first, and slides on the frame after that.
   */
  var _drawFirst = function _draw_first(oldPanel, newPanel, slide) {
    if (document.hidden || document.body.dataset.ready !== 'true' ||
        newPanel.className === 'current') {
      slide();
      return;
    }
    var done = false;
    var go = function() {
      if (!done) {
        done = true;
        newPanel.dataset.coming = 'sliding'; // until it has arrived
        slide();
      }
    };
    newPanel.dataset.coming = 'drawn';
    if (oldPanel) {
      oldPanel.dataset.coming = 'sliding'; // it leaves, but needs the same
    }
    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        setTimeout(go);
      });
    });
    // No frames come while the screen goes off.
    setTimeout(go, 250);
  };

  return {
    /**
     * Typically used with phone size device layouts.
     *
     * @alias module:PageTransitions#oneColumn
     * @param {String} oldPanel
     * @param {String} newPanel
     * @param {Function} callback
     */
    oneColumn: function pt_one_column(oldPanel, newPanel, callback) {
      if (oldPanel === newPanel) {
        callback();
        return;
      }

      _drawFirst(oldPanel, newPanel, function() {
        // switch previous/current classes
        if (oldPanel) {
          oldPanel.className = newPanel.className ? '' : 'previous';
        }
        if (newPanel.className === 'current') {
          delete newPanel.dataset.coming;
          _sendPanelReady(oldPanel && '#' + oldPanel.id, '#' + newPanel.id);

          if (callback) {
            callback();
          }
          return;
        }

        newPanel.className = 'current';

        /**
         * Most browsers now scroll content into view taking CSS transforms into
         * account.  That's not what we want when moving between <section>s,
         * because the being-moved-to section is offscreen when we navigate to its
         * #hash.  The transitions assume the viewport is always at document 0,0.
         * So add a hack here to make that assumption true again.
         * https://bugzilla.mozilla.org/show_bug.cgi?id=803170
         */
        if ((window.scrollX !== 0) || (window.scrollY !== 0)) {
          window.scrollTo(0, 0);
        }

        var arrived = false;
        var paintWait = function(evt) {
          // Not the end of something moving inside the panel.
          if (arrived || (evt && evt.target !== newPanel)) {
            return;
          }
          arrived = true;
          newPanel.removeEventListener('transitionend', paintWait);
          delete newPanel.dataset.coming;
          if (oldPanel) {
            delete oldPanel.dataset.coming;
          }
          if (oldPanel) {
            _sendPanelReady('#' + oldPanel.id, '#' + newPanel.id);

            if (oldPanel.className === 'current') {
              return;
            }
          } else {
            _sendPanelReady(null, '#' + newPanel.id);
          }

          if (callback) {
            callback();
          }
        };
        newPanel.addEventListener('transitionend', paintWait);
        // The event does not come if the slide was cut short, by the screen
        // going off for example. Nobody could leave the panel then.
        setTimeout(paintWait, 900);
      });
    },

    /**
     * Typically used with tablet size device layouts.
     *
     * @alias module:PageTransitions#twoColumn
     * @param {String} oldPanel
     * @param {String} newPanel
     * @param {Function} callback
     */
    twoColumn: function pt_two_column(oldPanel, newPanel, callback) {
      if (oldPanel === newPanel) {
        callback();
        return;
      }

      if (oldPanel) {
        oldPanel.className = newPanel.className ? '' : 'previous';
        newPanel.className = 'current';
        _sendPanelReady('#' + oldPanel.id, '#' + newPanel.id);
      } else {
        newPanel.className = 'current';
        _sendPanelReady(null, '#' + newPanel.id);
      }

      if (callback) {
        callback();
      }
    }
  };
});
