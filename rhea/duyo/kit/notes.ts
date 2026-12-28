/** Notices in the tray. The engine does not tell a page which of its own are still there, so they are held here. */
const there = new Map<Notification, { tag: string; data: unknown }>();

/** Puts a notice in the tray. One with the same `tag` goes in its place. */
export function notice(title: string, options: NotificationOptions, tapped?: () => void): Notification {
  const note = new Notification(title, options);
  const { tag = '', data } = options;
  if (tag) for (const [older, { tag: its }] of there) if (its === tag) there.delete(older);
  there.set(note, { tag, data });
  note.addEventListener('close', () => there.delete(note));
  if (tapped) note.addEventListener('click', tapped);
  return note;
}

/** Takes back the notices that are no news any more. */
export function takeNotices<Data>(which: (data: Data, tag: string) => boolean): void {
  for (const [note, { tag, data }] of [...there]) {
    if (!which(data as Data, tag)) continue;
    there.delete(note);
    note.close();
  }
}
