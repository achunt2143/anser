import { knownZone } from '../ical.js';
import type { Event } from '../model.js';
import { occurrences, readEvent } from '../series.js';

/** A small calendar server: one user, some calendars, as much of CalDAV as a phone asks for. */

export interface Asked {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string;
}
export interface Told {
  status: number;
  headers?: Record<string, string>;
  body?: string;
}

const FOREVER = 50 * 366 * 86_400_000;

export function calendarServer({ user = 'ada', password = 'pretend' } = {}) {
  let version = 0;
  const calendars = new Map([
    ['work', { name: 'Work & more', writable: true, tag: 1, items: new Map<string, { etag: string; ics: string }>() }],
    ['holidays', { name: 'Holidays', writable: false, tag: 1, items: new Map<string, { etag: string; ics: string }>() }],
  ]);
  const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const answer = (parts: string[]): Told => ({
    status: 207,
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
    body: `<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/">${parts.join('')}</d:multistatus>`,
  });
  const about = (href: string, props: string, missing = '') =>
    `<d:response><d:href>${xml(href)}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>${missing && `<d:propstat><d:prop>${missing}</d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat>`}</d:response>`;

  const server = {
    calendars,
    asked: [] as Asked[],
    password,
    put(calendar: string, name: string, ics: string) {
      const one = calendars.get(calendar)!;
      const etag = `"${++version}"`;
      one.items.set(name, { etag, ics });
      one.tag++;
      return etag;
    },
    remove(calendar: string, name: string) {
      const one = calendars.get(calendar)!;
      one.items.delete(name);
      one.tag++;
    },
    ask(asked: Asked): Told {
      server.asked.push(asked);
      const { method, path, body } = asked;
      const headers = Object.fromEntries(Object.entries(asked.headers).map(([name, value]) => [name.toLowerCase(), value]));
      if (path === '/.well-known/caldav') return { status: 301, headers: { Location: '/dav/' } };
      if (headers['authorization'] !== `Basic ${Buffer.from(`${user}:${server.password}`).toString('base64')}`) return { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Calendars"' } };
      const [, , , name = '', item = ''] = path.split('/').map(decodeURIComponent);
      if (method === 'PROPFIND') {
        if (path === '/dav/') return answer([about(path, '<d:current-user-principal><d:href>/dav/people/ada/</d:href></d:current-user-principal><d:resourcetype><d:collection/></d:resourcetype>', '<cal:calendar-home-set/>')]);
        if (path === '/dav/people/ada/') return answer([about(path, '<cal:calendar-home-set><d:href>/dav/calendars/</d:href></cal:calendar-home-set>')]);
        if (path !== '/dav/calendars/') return { status: 404 };
        return answer([
          about(path, '<d:resourcetype><d:collection/></d:resourcetype>'),
          about(`${path}tasks/`, '<d:resourcetype><d:collection/><cal:calendar/></d:resourcetype><cal:supported-calendar-component-set><cal:comp name="VTODO"/></cal:supported-calendar-component-set>'),
          ...[...calendars].map(([id, one]) =>
            about(
              `${path}${id}/`,
              `<d:resourcetype><d:collection/><cal:calendar/></d:resourcetype><d:displayname>${xml(one.name)}</d:displayname><cs:getctag>${one.tag}</cs:getctag><cal:supported-calendar-component-set><cal:comp name="VEVENT"/></cal:supported-calendar-component-set><d:current-user-privilege-set><d:privilege><d:read/></d:privilege>${one.writable ? '<d:privilege><d:write/></d:privilege>' : ''}</d:current-user-privilege-set>`,
            ),
          ),
        ]);
      }
      const calendar = calendars.get(name);
      if (!calendar) return { status: 404 };
      const base = `/dav/calendars/${name}/`;
      if (method === 'REPORT') {
        if (body.includes('calendar-multiget')) {
          const wanted = [...body.matchAll(/<D:href>([^<]*)<\/D:href>/g)].map(([, href]) => href!);
          return answer(
            wanted.map((href) => {
              const found = calendar.items.get(decodeURIComponent(href.split('/').at(-1)!));
              return found ? about(href, `<d:getetag>${xml(found.etag)}</d:getetag><cal:calendar-data>${xml(found.ics)}</cal:calendar-data>`) : `<d:response><d:href>${href}</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response>`;
            }),
          );
        }
        const [, year, month, day] = /time-range start="(\d{4})(\d\d)(\d\d)T/.exec(body)!.map(Number);
        const since = Date.UTC(year!, month! - 1, day);
        const near = ({ ics }: { ics: string }) => occurrences({ ...readEvent(ics)!, id: '', calendarId: '', ics } as Event, since, since + FOREVER / 10).length > 0;
        return answer([...calendar.items].filter(([, one]) => near(one)).map(([id, { etag }]) => about(base + encodeURIComponent(id), `<d:getetag>${xml(etag)}</d:getetag>`)));
      }
      if (!calendar.writable) return { status: 403 };
      const there = calendar.items.get(item);
      if (headers['if-none-match'] === '*' ? there : headers['if-match'] && headers['if-match'] !== there?.etag) return { status: 412 };
      if (method === 'PUT') return { status: there ? 204 : 201, headers: { ETag: server.put(name, item, body) } };
      if (method === 'DELETE') {
        if (!there) return { status: 404 };
        server.remove(name, item);
        return { status: 204 };
      }
      return { status: 405 };
    },
  };
  return server;
}
export type CalendarServer = ReturnType<typeof calendarServer>;

/** In place of the engine's XMLHttpRequest, for the tests: asks `server`, follows what it sends elsewhere. */
export const requestsTo = (server: CalendarServer, origin = 'https://calendar.example') =>
  class {
    status = 0;
    statusText = '';
    responseText = '';
    responseURL = '';
    timeout = 0;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    ontimeout: (() => void) | null = null;
    #asked = { method: '', path: '', headers: {} as Record<string, string>, body: '' };
    #origin = '';
    #answer: Told = { status: 0 };
    open(method: string, url: string) {
      const { origin, pathname } = new URL(url);
      this.#origin = origin;
      Object.assign(this.#asked, { method, path: pathname });
    }
    setRequestHeader(name: string, value: string) {
      this.#asked.headers[name] = value;
    }
    getResponseHeader(name: string) {
      return this.#answer.headers?.[name] ?? null;
    }
    send(body = '') {
      this.#asked.body = body;
      setTimeout(() => {
        if (this.#origin !== origin) return this.onerror?.();
        for (;;) {
          this.#answer = server.ask({ ...this.#asked });
          const to = this.#answer.headers?.['Location'];
          if (!to) break;
          this.#asked.path = to;
        }
        this.status = this.#answer.status;
        this.responseText = this.#answer.body ?? '';
        this.responseURL = origin + this.#asked.path;
        this.onload?.();
      });
    }
  };

/** An event as another program writes it. */
export const icsFrom = (uid: string, lines: string[], zone = ''): string =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Somebody//Else//EN', ...(zone && knownZone(zone) ? [] : zone ? [zone] : []), 'BEGIN:VEVENT', `UID:${uid}`, 'DTSTAMP:20261201T000000Z', ...lines, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
