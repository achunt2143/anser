'use strict';

(function(exports) {

  /**
   * What the calendar knows about the next days, and what is new per app.
   * Calendar and the system app write these settings.
   */
  const UPCOMING = 'rhea.calendar.upcoming';
  const COUNTS = 'rhea.notifications.counts';

  const MINUTE = 60 * 1000;

  /** An event stays for this long after it has begun. */
  const STILL_NEXT = 15 * MINUTE;

  /** From how far, and over how many pixels, the time fades. */
  const FADE_START = 8;
  const FADE_LENGTH = 48;

  /** Under the search field, once it has reached the top. */
  const SCROLLED_COLOR = '#2a0a12';

  /**
   * The top of Home: the time, the date, the next event and the search field.
   * It also keeps the live icons and the counts on the icons up to date.
   */
  function Glance(apps) {
    this.apps = apps;
    apps.glance = this;
    this.clock = document.getElementById('glance-clock');
    this.date = document.getElementById('glance-date');
    this.next = document.getElementById('glance-next');
    this.block = document.getElementById('glance');
    this.strip = document.querySelector('#apps-panel .search-strip');
    this.upcoming = [];
    this.timeout = null;

    for (var strip of document.querySelectorAll('.search-strip')) {
      strip.addEventListener('click', () => {
        window.__rheaCompat.call('search.open');
      });
    }
    this.next.addEventListener('click', () => this.openCalendar());

    document.addEventListener('visibilitychange', this);
    window.addEventListener('localized', this);
    window.addEventListener('timeformatchange', this);
    window.addEventListener('moztimechange', this);

    this.observe(UPCOMING, value => {
      this.upcoming = Array.isArray(value) ? value : [];
      this.showNext(new Date());
    });
    this.observe(COUNTS, value => this.apps.setCounts(value));
    this.tick();
  }

  Glance.prototype = {
    observe: function(name, callback) {
      var settings = navigator.mozSettings;
      if (!settings) {
        return;
      }
      settings.addObserver(name, e => callback(e.settingValue));
      var request = settings.createLock().get(name);
      request.onsuccess = () => callback(request.result[name]);
    },

    handleEvent: function() {
      this.tick();
    },

    tick: function() {
      clearTimeout(this.timeout);
      if (document.hidden) {
        return;
      }
      var now = new Date();
      this.clock.textContent = this.formatTime(now, false);
      this.date.textContent = now.toLocaleDateString(navigator.language,
        { weekday: 'long' }) + ' ' + now.getDate();
      this.showNext(now);
      this.apps.live.update(now);
      this.timeout = setTimeout(() => this.tick(),
        MINUTE - now.getTime() % MINUTE + 20);
    },

    formatTime: function(date, withHalf) {
      return new Intl.DateTimeFormat(navigator.languages, {
        hour: 'numeric', minute: '2-digit', hour12: navigator.mozHour12
      }).formatToParts(date)
        .filter(part => withHalf || part.type !== 'dayPeriod')
        .map(part => part.value).join('').trim();
    },

    /**
     * Today's next event, or else the first one of tomorrow.
     */
    showNext: function(now) {
      var midnight = days => new Date(
        now.getFullYear(), now.getMonth(), now.getDate() + days).getTime();
      var today = midnight(0), tomorrow = midnight(1);
      var event = this.upcoming.find(({ start, allDay }) => !allDay &&
          start > now.getTime() - STILL_NEXT && start < tomorrow) ||
        this.upcoming.find(({ start, end, allDay }) => allDay &&
          end > today && start < tomorrow) ||
        this.upcoming.find(({ start }) =>
          start >= tomorrow && start < midnight(2));

      this.next.hidden = !event;
      if (!event) {
        return;
      }
      var time = this.formatTime(new Date(event.start), true);
      if (event.start < tomorrow) {
        this.next.removeAttribute('data-l10n-id');
        this.next.textContent =
          event.allDay ? event.title : `${time}, ${event.title}`;
      } else {
        document.l10n.setAttributes(this.next, event.allDay ?
          'glance-tomorrow-allday' : 'glance-tomorrow',
          { time: time, title: event.title });
      }
    },

    openCalendar: function() {
      this.apps.iterateIcons(icon => {
        if (this.apps.live.nameOf(icon) === 'calendar') {
          icon.launch();
        }
      });
    },

    /**
     * The colour of the status bar; "transparent" keeps the time out of it.
     */
    get color() {
      return this.timeGone ? SCROLLED_COLOR : 'transparent';
    },

    /**
     * The time fades before it runs into the status bar, which then shows it.
     * The search field has a ground of its own once icons pass below it.
     */
    updateTop: function(appsVisible) {
      var top = appsVisible ? this.apps.scrollable.scrollTop : Infinity;
      this.block.style.opacity =
        Math.min(1, Math.max(0, 1 - (top - FADE_START) / FADE_LENGTH));

      // The field stops below the status bar: that is its `top`.
      document.body.classList.toggle('scrolled', top >
        this.block.offsetHeight - parseFloat(getComputedStyle(this.strip).top));

      var timeGone = top > FADE_START + FADE_LENGTH / 2;
      if (timeGone !== this.timeGone) {
        this.timeGone = timeGone;
        if (!document.body.classList.contains('dialog-active')) {
          this.apps.meta.content = this.color;
        }
      }
    }
  };

  exports.Glance = Glance;

}(window));
