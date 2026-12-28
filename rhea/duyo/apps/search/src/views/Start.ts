import { activity, followStore } from '#kit';
import { kept } from '#kit/db.js';
import { view, type Component } from '@duyojs/duyo';

import { history, openPage, topSites, type Place } from '../places.js';
import spec from './Start.view.json';
import type { CodeBehind } from './Start.view.gen.js';
import './rows.js';

const ENOUGH = 'shouldSuppressPrivateDialog';

/** newtab.html: the page a new window of the browser begins with. `hidden` is a private one. */
export default view(
  { ...spec, published: { hidden: false } },
  {
    create() {
      this.inherited();
      if (this.get('hidden')) {
        this.setAppearance('dark');
        this.set('classes', 'search-hidden');
        void kept.get(ENOUGH, false).then((enough) => this.$.note.setShowing(!enough));
      }
      let drawing = 0;
      const draw = () => {
        cancelAnimationFrame(drawing);
        drawing = requestAnimationFrame(() => this.draw());
      };
      void followStore<Place>('places', draw).then((places) => {
        this.places = places;
        this.draw();
      });
    },
    draw() {
      const places = this.places as Map<string, Place> | undefined;
      if (!places || this.destroyed) return;
      const sites = topSites(places.values());
      this.$.sites.setItems(sites);
      this.$.sitesTitle.setShowing(sites.length > 0);
      this.$.visits.setItems(history(places.values()));
      this.$.empty.setShowing(!sites.length);
    },
    opened(_sender: Component, { value }: Record<string, unknown>) {
      openPage((value as Place).url);
      return true;
    },
    noteRead() {
      this.$.note.setShowing(false);
      if (this.$.enough.checked) void kept.set(ENOUGH, true);
      return true;
    },
    moreTapped() {
      void activity('view', { type: 'url', url: 'https://support.mozilla.org/kb/private-browsing-firefox-os' }).catch(() => {});
      return true;
    },
  } satisfies CodeBehind & Record<string, unknown>,
);
