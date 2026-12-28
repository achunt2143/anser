import { dataOf } from '#kit';
import { view, type Component, type ComponentDefinition } from '@duyojs/duyo';

import type { Account, Folder } from '../engine.js';
import { account, allAccounts, allFolders, onMail, shown } from '../mail.js';
import spec from './Drawer.view.json';
import type { CodeBehind } from './Drawer.view.gen.js';

const ICONS: Partial<Record<Folder['type'], string>> = { inbox: 'mail', outbox: 'send', sent: 'send', drafts: 'edit', localdrafts: 'edit', trash: 'trash', junk: 'alert', starred: 'star' };

/** Folder rows, deeper ones further in. The other accounts are above them, when there are several. */
export const folderRows = (folders: Folder[], ontap: string): ComponentDefinition[] =>
  folders.map((folder) => ({
    kind: 'Kit.Item',
    classes: 'mail-folder',
    style: `--deep: ${folder.depth}`,
    icon: ICONS[folder.type] ?? 'folder',
    content: folder.name,
    value: folder.unread ? String(folder.unread) : '',
    ...(folder.selectable ? { ontap, data: folder } : { disabled: true }),
  }));

export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(onMail(() => this.draw()));
    this.draw();
  },
  draw() {
    if (this.destroyed) return;
    const accounts = allAccounts();
    const now = shown();
    this.$.header.setContent(accounts.length === 1 ? accounts[0]!.name : 'Folders');
    const rows: ComponentDefinition[] = [
      ...(accounts.length > 1
        ? [
            { kind: 'rhea.Subheader', content: 'Accounts' },
            // By number, not the account itself: what is drawn is compared as text.
            ...accounts.map(({ id, name }) => ({ kind: 'Kit.Item', content: name, detail: id === now?.id ? 'Shown now' : '', ontap: 'accountTapped', data: id })),
            { kind: 'rhea.Subheader', content: 'Folders' },
          ]
        : []),
      ...folderRows(allFolders(), 'folderTapped'),
    ];
    const text = rows.map(({ kind, content, value, style, detail, disabled }) => [kind, content, value, style, detail, disabled].join('|')).join('\n') + (now?.id ?? '');
    // Only when something in it is another: a finger may be on it.
    if (text === this.drawn) return;
    this.drawn = text;
    this.$.list.destroyComponents();
    this.$.list.createComponents(rows, { owner: this as unknown as Component });
  },
  accountTapped(sender: Component) {
    this.doAccount({ value: account(dataOf<string>(sender)) as Account });
    return true;
  },
  folderTapped(sender: Component) {
    this.doFolder({ value: dataOf<Folder>(sender) });
    return true;
  },
  settingsTapped() {
    this.doSettings({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
