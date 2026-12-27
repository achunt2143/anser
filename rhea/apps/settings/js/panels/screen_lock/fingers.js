define(function(require) {
  'use strict';

  var DialogService = require('modules/dialog_service');

  /**
   * The fingers that unlock the phone, where it has a reader for them. Who
   * adds one has to know the passcode, if there is one.
   */
  return function ctor_fingers(panel, screenLock) {
    var reader = navigator.rheaFinger;
    if (!reader) {
      return { stop() {} };
    }
    var box = panel.querySelector('.fingers');
    var list = box.querySelector('ul');
    var add = box.querySelector('.finger-add');
    var adding = box.querySelector('.finger-adding');
    box.hidden = false;

    function update() {
      list.querySelectorAll('.finger').forEach(row => row.remove());
      reader.fingers.forEach(finger => {
        var row = document.createElement('li');
        row.className = 'finger';
        var name = document.createElement('p');
        document.l10n.setAttributes(name, 'fingerprint-name',
          { n: finger.number });
        var remove = document.createElement('button');
        remove.dataset.l10nId = 'delete';
        remove.addEventListener('click', () => ask(finger));
        row.append(name, remove);
        list.insertBefore(row, add);
      });
      adding.hidden = reader.adding === null;
      add.hidden = !adding.hidden || reader.fingers.length >= 5;
      adding.querySelector('progress').value = reader.adding || 0;
    }

    function ask(finger) {
      DialogService.confirm(
        { id: 'fingerprint-delete', args: { n: finger.number } },
        { title: 'fingerprints',
          submitButton: { id: 'delete', style: 'danger' },
          cancelButton: 'cancel' }
      ).then(result => {
        if (result.type === 'submit') {
          reader.remove(finger.id).catch(e => console.warn(e.message));
        }
      });
    }

    function learn() {
      reader.add().catch(e => {
        if (!/AbortError/.test(e.message)) {
          DialogService.alert('fingerprint-failed', { title: 'fingerprints' });
        }
      });
    }

    add.addEventListener('click', () => {
      if (screenLock._settings.passcodeEnabled) {
        // The dialog has to be gone first.
        var known = false;
        DialogService.show('screenLock-passcode', {
          mode: 'check',
          checked: () => { known = true; }
        }).then(() => known && learn());
      } else {
        learn();
      }
    });
    adding.querySelector('button').addEventListener('click',
      () => reader.stop());
    reader.addEventListener('change', update);
    update();

    return {
      stop() {
        if (reader.adding !== null) {
          reader.stop();
        }
      }
    };
  };
});
