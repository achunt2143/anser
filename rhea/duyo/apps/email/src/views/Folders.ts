import { dataOf } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import type { Folder } from '../engine.js';
import { allFolders } from '../mail.js';
import { folderRows } from './Drawer.js';
import spec from './Folders.view.json';
import type { CodeBehind } from './Folders.view.gen.js';

/** Where to move messages to. */
export default view(spec, {
  create() {
    this.inherited();
    const from = (this.from as Folder | null)?.id;
    // A folder that takes nothing is shown only for those in it.
    const rows = allFolders()
      .filter((folder) => folder.isValidMoveTarget || folder.type === 'nomail')
      .map((folder) => ({ ...folder, unread: 0, selectable: folder.selectable && folder.isValidMoveTarget && folder.id !== from }));
    this.$.list.createComponents(folderRows(rows, 'folderTapped'), { owner: this as unknown as Component });
  },
  folderTapped(sender: Component) {
    const { id } = dataOf<Folder>(sender);
    this.doChosen({ value: allFolders().find((folder) => folder.id === id) });
    return true;
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
