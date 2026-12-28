import type { Contact } from '#kit/contacts.js';
import { importFromFiles, importFromSim } from '#kit/importing.js';
import { cardReady, followMobile } from '#kit/mobile.js';
import { view, type Component } from '@duyojs/duyo';

import spec from './People.view.json';
import type { CodeBehind } from './People.view.gen.js';

type Row = Component & { setDetail(text: string): void; setDisabled(disabled: boolean): void };
const importedText = (count: number, none: string) => (count === 0 ? none : count === 1 ? 'Imported one contact' : `Imported ${count} contacts`);

/** Brings the contacts over from the phone before. */
export default view(spec, {
  create() {
    this.inherited();
    this.$.files.setDetail('Contacts from its .vcf files');
    this.onDestroy(followMobile(() => {
      if (this.simDone) return;
      this.$.sim.setDisabled(!cardReady());
      this.$.sim.setDetail(cardReady() ? 'Not imported yet' : 'Insert or unlock your SIM card');
    }));
  },
  async bring(row: Row, from: () => Promise<Contact[] | null>, none: string, failed: string): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    row.setDisabled(true);
    row.setDetail('Importing contacts…');
    try {
      const some = await from();
      if (this.destroyed) return true;
      row.setDetail(importedText(some?.length ?? 0, none));
      // With nothing there it can be tried again, with another card.
      row.setDisabled(!!some?.length);
      return !!some?.length;
    } catch (error) {
      console.error(error);
      if (this.destroyed) return false;
      row.setDisabled(false);
      row.setDetail(failed);
      return false;
    } finally {
      this.busy = false;
    }
  },
  simTapped() {
    void this.bring(this.$.sim, importFromSim, 'No contacts detected on SIM to import', 'Could not import contacts from SIM').then((done: boolean) => (this.simDone = done));
    return true;
  },
  filesTapped() {
    void this.bring(this.$.files, importFromFiles, 'No contacts detected on memory card to import', 'Could not import contacts from memory card');
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
