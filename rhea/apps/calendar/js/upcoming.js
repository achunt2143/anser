define(function(require, exports) {
'use strict';

// Rhea: keeps the events of the coming weeks in a setting
// ---
// Home shows the next event below the time, and Calendar is mostly closed
// then. So whenever events change, this module writes the ones that come next
// into a setting: their title and when they are, nothing else.

var core = require('core');
var debounce = require('utils/mout').debounce;
var isAllDay = require('common/calc').isAllDay;

var SETTING = 'rhea.calendar.upcoming';
var DAYS = 60;
var MAX_EVENTS = 100;

// one sync saves many events
var DELAY = 500;

exports.init = function() {
  var settings = navigator.mozSettings;
  if (!settings) {
    return;
  }

  ['Event', 'Busytime'].forEach(name => {
    var store = core.storeFactory.get(name);
    store.on('persist', update);
    store.on('remove', update);
  });
  core.storeFactory.get('Calendar').on('calendarVisibilityChange', update);
  core.syncController.on('syncComplete', update);
  update();
};

var update = debounce(function() {
  var now = new Date();
  var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var span = {
    start: today.getTime(),
    end: new Date(today).setDate(today.getDate() + DAYS)
  };

  var calendarStore = core.storeFactory.get('Calendar');
  var eventStore = core.storeFactory.get('Event');
  core.storeFactory.get('Busytime').loadSpan(span, (err, busytimes) => {
    if (err) {
      console.error('Could not load the coming events', err);
      return;
    }

    busytimes = busytimes
      .filter(busy => calendarStore.shouldDisplayCalendar(busy.calendarId))
      .slice(0, MAX_EVENTS);
    var ids = Array.from(new Set(busytimes.map(busy => busy.eventId)));
    eventStore.findByIds(ids).then(events => {
      var upcoming = busytimes.filter(busy => events[busy.eventId]).map(
        ({ eventId, startDate, endDate }) => ({
          title: events[eventId].remote.title || '',
          start: startDate.getTime(),
          end: endDate.getTime(),
          allDay: isAllDay(startDate, startDate, endDate)
        }));
      navigator.mozSettings.createLock().set({ [SETTING]: upcoming });
    }).catch(e => console.error('Could not save the coming events', e));
  });
}, DELAY);

});
