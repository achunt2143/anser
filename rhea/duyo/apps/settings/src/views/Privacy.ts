import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import spec from './Privacy.view.json';
import type { CodeBehind } from './Privacy.view.gen.js';

export default view(spec, {
  historyTapped() {
    this.$.history.setOpen(true);
    return true;
  },
  async historyConfirmed() {
    this.$.history.setOpen(false);
    await settings.set({ 'clear.browser.history': true });
    this.$.toast.say('Browsing history cleared.');
  },
  cookiesTapped() {
    this.$.cookies.setOpen(true);
    return true;
  },
  async cookiesConfirmed() {
    this.$.cookies.setOpen(false);
    await settings.set({ 'clear.browser.private-data': true });
    this.$.toast.say('Cookies and cache deleted.');
  },
} satisfies CodeBehind & Record<string, unknown>);
