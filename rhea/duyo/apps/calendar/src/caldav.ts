import type { Trouble } from './model.js';

/** Talking to a calendar server (CalDAV, RFC 4791): finding the calendars, asking what is new, sending what was changed. */

export class Wrong extends Error {
  constructor(
    readonly reason: Trouble | 'changed',
    message = '',
  ) {
    super(message || reason);
  }
}

export interface Login {
  user: string;
  password: string;
}

interface Answer {
  status: number;
  /** After it was sent elsewhere. */
  url: string;
  etag: string;
  text: string;
}

const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

function send(method: string, url: string, { user, password }: Login, headers: Record<string, string> = {}, body?: string): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const request = new (XMLHttpRequest as unknown as new (options: object) => XMLHttpRequest)({ mozSystem: true, mozAnon: true });
    request.open(method, url);
    request.timeout = 60_000;
    request.setRequestHeader('Authorization', `Basic ${base64(`${user}:${password}`)}`);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.onload = () => {
      const { status, statusText, responseText: text } = request;
      const answer = { status, url: request.responseURL || url, etag: request.getResponseHeader('ETag') ?? '', text };
      if (status === 401 || status === 403) reject(new Wrong('login', `${status} ${statusText}`));
      else if (status === 409 || status === 412) reject(new Wrong('changed', `${status} ${statusText}`));
      else if (status >= 400) reject(Object.assign(new Wrong('server', `${status} ${statusText}`), { status }));
      else resolve(answer);
    };
    request.onerror = request.ontimeout = () => reject(new Wrong(navigator.onLine ? 'server' : 'offline', `${new URL(url).host} cannot be reached`));
    request.send(body);
  });
}

// ---- XML -------------------------------------------------------------------------------------------------------------

const DAV = 'DAV:';
const CAL = 'urn:ietf:params:xml:ns:caldav';
const SERVER = 'http://calendarserver.org/ns/';
const SPACES = `xmlns:D="${DAV}" xmlns:C="${CAL}" xmlns:S="${SERVER}"`;

const escaped = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
const find = (of: Element | Document, space: string, name: string): Element[] => [...of.getElementsByTagNameNS(space, name)];
const textIn = (of: Element, space: string, name: string): string => find(of, space, name)[0]?.textContent?.trim() ?? '';

interface Item {
  url: string;
  /** Only the properties the server has. */
  props: Element;
}

function items({ text, url }: Answer): Item[] {
  const xml = new DOMParser().parseFromString(text, 'text/xml');
  if (!find(xml, DAV, 'multistatus').length) throw new Wrong('server', 'This is no calendar server');
  return find(xml, DAV, 'response').flatMap((response) => {
    const href = textIn(response, DAV, 'href');
    const good = find(response, DAV, 'propstat').find((one) => / 2\d\d( |$)/.test(textIn(one, DAV, 'status')));
    const props = good && find(good, DAV, 'prop')[0];
    return href && props ? [{ url: new URL(href, url).href, props }] : [];
  });
}

const propfind = async (url: string, login: Login, depth: 0 | 1, props: string): Promise<{ url: string; items: Item[] }> => {
  const answer = await send('PROPFIND', url, login, { Depth: String(depth), 'Content-Type': 'application/xml; charset=utf-8' }, `<?xml version="1.0" encoding="utf-8"?><D:propfind ${SPACES}><D:prop>${props}</D:prop></D:propfind>`);
  return { url: answer.url, items: items(answer) };
};

const report = async (url: string, login: Login, body: string): Promise<Item[]> => items(await send('REPORT', url, login, { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' }, `<?xml version="1.0" encoding="utf-8"?>${body}`));

// ---- Finding the calendars -------------------------------------------------------------------------------------------

const hrefIn = (item: Item | undefined, space: string, name: string): string | null => {
  const property = item && find(item.props, space, name)[0];
  const href = property && textIn(property, DAV, 'href');
  if (!href) return null;
  const url = new URL(href, item.url);
  // The password goes there, too: never to a place without encryption when it began with one.
  if (item.url.startsWith('https:') && url.protocol !== 'https:') throw new Wrong('server', `${url.host} is not encrypted`);
  return url.href;
};

/** What was typed, as an address. */
export function addressOf(typed: string): string | null {
  const text = typed.trim();
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname ? url.href : null;
  } catch {
    return null;
  }
}

/** Where the calendars of a user are, from the server's address or any other they were given. */
export async function findHome(typed: string, login: Login): Promise<string> {
  const ask = '<D:current-user-principal/><D:principal-URL/><C:calendar-home-set/><D:resourcetype/>';
  const isCalendar = (item: Item | undefined) => !!item && find(item.props, CAL, 'calendar').length > 0;
  const places = [typed, new URL('/.well-known/caldav', typed).href];
  let last: unknown = new Wrong('server', 'No calendars were found there');
  for (const place of places) {
    try {
      const { items: found } = await propfind(place, login, 0, ask);
      const [item] = found;
      const home = hrefIn(item, CAL, 'calendar-home-set');
      if (home) return home;
      const principal = hrefIn(item, DAV, 'current-user-principal') ?? hrefIn(item, DAV, 'principal-URL');
      if (principal) {
        const own = await propfind(principal, login, 0, '<C:calendar-home-set/>');
        const there = hrefIn(own.items[0], CAL, 'calendar-home-set');
        if (there) return there;
      }
      if (isCalendar(item)) return item!.url;
    } catch (error) {
      // Who is not let in will not be let in elsewhere; what is not there may be.
      if (!(error instanceof Wrong) || error.reason === 'login' || error.reason === 'offline') throw error;
      last = error;
    }
  }
  throw last;
}

export interface RemoteCalendar {
  url: string;
  name: string;
  tag: string;
  writable: boolean;
}

export async function calendarsIn(home: string, login: Login): Promise<RemoteCalendar[]> {
  const { items: found } = await propfind(home, login, 1, '<D:resourcetype/><D:displayname/><D:current-user-privilege-set/><C:supported-calendar-component-set/><S:getctag/>');
  return found.flatMap(({ url, props }) => {
    const type = find(props, DAV, 'resourcetype')[0];
    if (!type || !find(type, CAL, 'calendar').length) return [];
    const parts = find(props, CAL, 'comp').map((one) => one.getAttribute('name')?.toUpperCase());
    if (parts.length && !parts.includes('VEVENT')) return []; // tasks
    const rights = find(props, DAV, 'current-user-privilege-set')[0];
    const may = !rights || ['all', 'write', 'write-content'].some((name) => find(rights, DAV, name).length > 0);
    const name = textIn(props, DAV, 'displayname') || decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? '');
    return [{ url, name, tag: textIn(props, SERVER, 'getctag'), writable: may }];
  });
}

// ---- Events ----------------------------------------------------------------------------------------------------------

/** Only a strong version can be asked for. */
const only = (etag: string): Record<string, string> => (etag && !etag.startsWith('W/') ? { 'If-Match': etag } : {});
const stamp = (moment: number) => `${new Date(moment).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;

/** The events that are after a moment, or go on until then: their addresses and versions. */
export async function versions(calendar: string, login: Login, since: number): Promise<Map<string, string>> {
  const found = await report(
    calendar,
    login,
    `<C:calendar-query ${SPACES}><D:prop><D:getetag/></D:prop><C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VEVENT"><C:time-range start="${stamp(since)}"/></C:comp-filter></C:comp-filter></C:filter></C:calendar-query>`,
  );
  return new Map(found.map(({ url, props }) => [url, textIn(props, DAV, 'getetag')]));
}

export interface RemoteEvent {
  url: string;
  etag: string;
  ics: string;
}

export async function fetchEvents(calendar: string, login: Login, urls: string[]): Promise<RemoteEvent[]> {
  const found: RemoteEvent[] = [];
  // Not all in one answer: it is held in memory twice while it is read.
  for (let at = 0; at < urls.length; at += 50) {
    const hrefs = urls.slice(at, at + 50).map((url) => `<D:href>${escaped(new URL(url).pathname)}</D:href>`);
    const some = await report(calendar, login, `<C:calendar-multiget ${SPACES}><D:prop><D:getetag/><C:calendar-data/></D:prop>${hrefs.join('')}</C:calendar-multiget>`);
    found.push(...some.map(({ url, props }) => ({ url, etag: textIn(props, DAV, 'getetag'), ics: textIn(props, CAL, 'calendar-data') })).filter(({ ics }) => ics));
  }
  return found;
}

/** Sends an event: a new one, or in place of the version that is known. Says its new version, if the server does. */
export const putEvent = async (url: string, login: Login, ics: string, etag: string | null): Promise<string> =>
  (await send('PUT', url, login, { 'Content-Type': 'text/calendar; charset=utf-8', ...(etag === null ? { 'If-None-Match': '*' } : only(etag)) }, ics)).etag;

export async function deleteEvent(url: string, login: Login, etag: string): Promise<void> {
  try {
    await send('DELETE', url, login, only(etag));
  } catch (error) {
    // Somebody was faster: it is gone, as wanted.
    if (![404, 410].includes((error as { status?: number }).status ?? 0)) throw error;
  }
}
