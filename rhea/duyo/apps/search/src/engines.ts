import { fetchJson, settings } from '#kit';

/** `{searchTerms}` stands for the words in both addresses. */
export interface Engine {
  title: string;
  searchUrl: string;
  suggestUrl: string;
}

/** Kept as a setting, where Settings reads what there is to choose. */
interface Known {
  version: number;
  defaultEngine: string;
  providers: Record<string, Engine>;
}

const LIST = 'search.cache';
const CHOSEN = 'search.provider';

const BROUGHT: Known = {
  version: 3,
  defaultEngine: 'google',
  providers: {
    yahoo: { title: 'Yahoo', searchUrl: 'https://search.yahoo.com/yhs/search?p={searchTerms}', suggestUrl: 'https://search.yahoo.com/sugg/ff?command={searchTerms}&output=fxjson' },
    google: { title: 'Google', searchUrl: 'https://www.google.com/search?q={searchTerms}', suggestUrl: 'https://www.google.com/complete/search?q={searchTerms}&client=firefox' },
    bing: { title: 'Bing', searchUrl: 'https://www.bing.com/search?q={searchTerms}', suggestUrl: 'https://www.bing.com/osjson.aspx?query={searchTerms}' },
    ddg: { title: 'DuckDuckGo', searchUrl: 'https://duckduckgo.com/?t=ffos&q={searchTerms}', suggestUrl: 'https://ac.duckduckgo.com/ac/?q={searchTerms}&type=list' },
  },
};

export interface Engines {
  all: Record<string, Engine>;
  chosen: string;
}

/** The engines, and the one in use, now and whenever another is chosen. Returns how to stop. */
export function followEngines(changed: (engines: Engines) => void): () => void {
  let stop = () => {};
  let over = false;
  void settings.get<Known | null>(LIST, null).then((known) => {
    if (over) return;
    if (known?.version !== BROUGHT.version) {
      known = BROUGHT;
      void settings.set({ [LIST]: BROUGHT });
    }
    const { providers: all, defaultEngine } = known;
    stop = settings.watch<string | false>(CHOSEN, false, (name) => changed({ all, chosen: name && name in all ? name : defaultEngine }));
  });
  return () => {
    over = true;
    stop();
  };
}

export const choose = (name: string): Promise<void> => settings.set({ [CHOSEN]: name });

export const searchAddress = ({ searchUrl }: Engine, words: string): string => searchUrl.replace('{searchTerms}', encodeURIComponent(words));

/** What others searched for that begins the same way. */
export async function suggestions({ suggestUrl }: Engine, words: string): Promise<string[]> {
  const [, list] = await fetchJson<[string, string[]]>(suggestUrl.replace('{searchTerms}', encodeURIComponent(words)));
  return Array.isArray(list) ? list.map(String) : [];
}

/** What was typed, as an address; or null when it is something to search for. */
export function addressOf(typed: string): string | null {
  const text = typed.trim();
  if (/^[a-z][a-z\d+.-]*:\/\/\S/i.test(text) || /^(about|data|view-source):\S/i.test(text)) return URL.canParse(text) ? text : null;
  const host = text.split(/[/?#]/)[0]!;
  const numbers = /^[\d.,]+$/.test(host) && !/^\d+(\.\d+){3}$/.test(host); // 3.5 is no place
  if (numbers || /\s/.test(host) || !/(\.[^.]|:\d+$|^localhost$)/.test(host)) return null;
  return URL.canParse(`http://${text}`) ? `http://${text}` : null;
}
