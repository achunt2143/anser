import { kept } from '#kit/db.js';

/** A message that is not finished: in a conversation, or with people it is for. */
export interface Draft {
  id: number;
  threadId: number | null;
  recipients: string[];
  content: string[];
  timestamp: number;
  type: 'sms';
}

/** Kept as Gaia kept them, so that none is lost by the change of apps. */
type Index = Array<[number | null, Draft[]]>;
const KEY = 'draft index';

export const textOf = ({ content }: Draft): string => (content ?? []).filter((part) => typeof part === 'string').join('\n');

export async function allDrafts(): Promise<Draft[]> {
  const index = await kept.get<Index>(KEY, []);
  return index.flatMap(([, drafts]) => drafts).filter((draft) => textOf(draft).trim() || draft.recipients?.length);
}

const save = (drafts: Draft[]): Promise<unknown> => {
  const index = new Map<number | null, Draft[]>();
  for (const draft of drafts) index.set(draft.threadId, [...(index.get(draft.threadId) ?? []), draft]);
  return kept.set(KEY, [...index]);
};

let last: Promise<unknown> = Promise.resolve();
/** One after the other: each change starts from what the one before it left. */
const change = (how: (drafts: Draft[]) => Draft[]): Promise<void> => {
  const done = last.then(async () => void (await save(how(await allDrafts()))));
  last = done.catch(() => {});
  return done;
};

/** Keeps what was written, or forgets it when there is nothing left. A conversation has one draft at most. */
export const keepDraft = (draft: { id?: number | undefined; threadId: number | null; recipients: string[]; text: string }): Promise<void> => {
  const { id = Date.now(), threadId, recipients, text } = draft;
  return change((drafts) => [
    ...drafts.filter((one) => one.id !== id && (threadId === null || one.threadId !== threadId)),
    ...(text.trim() || (threadId === null && recipients.length) ? [{ id, threadId, recipients, content: text ? [text] : [], timestamp: Date.now(), type: 'sms' as const }] : []),
  ]);
};
export const forgetDrafts = (gone: (draft: Draft) => boolean): Promise<void> => change((drafts) => drafts.filter((draft) => !gone(draft)));
