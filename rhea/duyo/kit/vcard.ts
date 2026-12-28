import { nameOf, type Address, type Contact, type ContactFields, type Labelled } from './contacts.js';

/** Contacts as files (vCard): 2.1, 3.0 and 4.0 are read, 3.0 is written, as Gaia did. */
interface Line {
  name: string;
  /** By name, in capitals. A bare one (`TEL;CELL`) counts as a type. */
  params: Map<string, string[]>;
  value: string;
}

const quotedPrintable = (text: string, charset: string): string => {
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (let i = 0; i < text.length; i++) {
    const hex = text[i] === '=' && /^[\dA-F]{2}$/i.test(text.slice(i + 1, i + 3));
    if (hex) {
      bytes.push(parseInt(text.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(...encoder.encode(text[i]));
  }
  try {
    return new TextDecoder(charset).decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder().decode(new Uint8Array(bytes));
  }
};

/** Cuts at a separator that is not written as `\;`, and undoes what is. */
const cut = (value: string, at: string): string[] => {
  const parts = [''];
  for (let i = 0; i < value.length; i++) {
    const char = value[i]!;
    if (char === '\\' && i + 1 < value.length) {
      const next = value[++i]!;
      parts[parts.length - 1] += next === 'n' || next === 'N' ? '\n' : next;
    } else if (char === at) parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim());
};

function* linesOf(text: string): Generator<Line> {
  const rows = text.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < rows.length; i++) {
    let row = rows[i]!;
    while (/^[ \t]/.test(rows[i + 1] ?? '')) row += rows[++i]!.slice(1);
    // 2.1 goes on after a `=` at the end of a line.
    while (/QUOTED-PRINTABLE/i.test(row) && row.endsWith('=') && i + 1 < rows.length) row = row.slice(0, -1) + rows[++i]!;
    const colon = row.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    if (colon < 0) continue;
    const [head = '', ...rest] = row.slice(0, colon).split(';');
    const params = new Map<string, string[]>();
    for (const param of rest) {
      const [key, value] = param.includes('=') ? [param.slice(0, param.indexOf('=')).toUpperCase(), param.slice(param.indexOf('=') + 1)] : ['TYPE', param];
      params.set(key, [...(params.get(key) ?? []), ...value.replace(/"/g, '').split(',')]);
    }
    let value = row.slice(colon + 1);
    const encoding = params.get('ENCODING')?.[0]?.toUpperCase() ?? (params.get('TYPE')?.some((type) => /^quoted-printable$/i.test(type)) ? 'QUOTED-PRINTABLE' : '');
    if (encoding === 'QUOTED-PRINTABLE') value = quotedPrintable(value, params.get('CHARSET')?.[0] ?? 'utf-8');
    yield { name: head.slice(head.lastIndexOf('.') + 1).toUpperCase(), params, value };
  }
}

function typeOf(params: Map<string, string[]>, kind: 'tel' | 'email' | 'adr'): string[] {
  const types = (params.get('TYPE') ?? []).map((type) => type.toLowerCase());
  const has = (...some: string[]) => some.some((type) => types.includes(type));
  if (kind === 'tel') return [has('fax') ? (has('home') ? 'faxHome' : has('work') ? 'faxOffice' : 'faxOther') : has('cell', 'mobile', 'iphone') ? 'mobile' : has('home') ? 'home' : has('work') ? 'work' : 'other'];
  return [has('home') ? 'home' : has('work') ? 'work' : kind === 'adr' ? 'current' : 'other'];
}

const picture = (line: Line): Blob | null => {
  const inline = /^data:([^;,]+);base64,(.*)$/s.exec(line.value);
  const encoded = inline?.[2] ?? (/^B|BASE64/i.test(line.params.get('ENCODING')?.[0] ?? '') || line.params.get('TYPE')?.some((type) => /base64/i.test(type)) ? line.value : null);
  if (!encoded) return null;
  try {
    const bytes = Uint8Array.from(atob(encoded.replace(/\s/g, '')), (char) => char.charCodeAt(0));
    const type = line.params.get('TYPE')?.find((one) => /^(jpe?g|png|gif)$/i.test(one))?.toLowerCase().replace('jpg', 'jpeg') ?? 'jpeg';
    return new Blob([bytes], { type: inline?.[1] ?? `image/${type}` });
  } catch {
    return null;
  }
};

const day = (value: string): Date | null => {
  const [, year, month, date] = /^(\d{4})-?(\d\d)-?(\d\d)/.exec(value) ?? [];
  return year ? new Date(Date.UTC(Number(year), Number(month) - 1, Number(date))) : null;
};

export function readVcards(text: string): ContactFields[] {
  const all: ContactFields[] = [];
  let now: ContactFields | null = null;
  for (const line of linesOf(text)) {
    const { name, params, value } = line;
    if (name === 'BEGIN') {
      now = /VCARD/i.test(value) ? { givenName: null, familyName: null, name: null, tel: [], email: [], adr: [] } : now;
    } else if (!now) {
      continue;
    } else if (name === 'END') {
      const names = [now.givenName?.[0], now.familyName?.[0]].filter(Boolean).join(' ');
      if (names) now.name = [names];
      else if (now.name?.[0]) now.givenName = now.name;
      if (now.name?.[0] || now.tel!.length || now.email!.length || now.org?.[0]) all.push(now);
      now = null;
    } else if (name === 'N') {
      const [family, given] = cut(value, ';');
      now.familyName = family ? [family] : null;
      now.givenName = given ? [given] : null;
    } else if (name === 'FN') now.name = [cut(value, '\0')[0]!];
    else if (name === 'ORG') now.org = [cut(value, ';').filter(Boolean).join(', ')];
    else if (name === 'NOTE') now.note = [...(now.note ?? []), cut(value, '\0')[0]!];
    else if (name === 'TEL') now.tel!.push({ type: typeOf(params, 'tel'), value: value.replace(/^tel:/i, '').trim() });
    else if (name === 'EMAIL') now.email!.push({ type: typeOf(params, 'email'), value: value.replace(/^mailto:/i, '').trim() });
    else if (name === 'ADR') {
      const [, , streetAddress, locality, region, postalCode, countryName] = cut(value, ';');
      now.adr!.push({ type: typeOf(params, 'adr'), streetAddress, locality, region, postalCode, countryName });
    } else if (name === 'BDAY') now.bday = day(value);
    else if (name === 'ANNIVERSARY') now.anniversary = day(value);
    else if (name === 'PHOTO') {
      const photo = picture(line);
      if (photo) now.photo = [photo];
    } else if (name === 'CATEGORIES' || name === 'CATEGORY') now.category = cut(value, ',').filter((one) => one === 'favorite');
  }
  return all;
}

const safe = (value: string | null | undefined): string => (value ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const TYPES: Record<string, string> = { mobile: 'CELL', faxHome: 'FAX,HOME', faxOffice: 'FAX,WORK', faxOther: 'FAX', home: 'HOME', work: 'WORK' };
const typed = (name: string, { type }: { type?: string[] | null }): string => (TYPES[type?.[0] ?? ''] ? `${name};TYPE=${TYPES[type![0]!]}` : name);
/** No line may be longer than 75 characters; the next one goes on after a space. */
const fold = (line: string): string => line.replace(/(.{74})(?=.)/gu, '$1\r\n ');

async function photoLine(contact: Contact): Promise<string[]> {
  const photo = contact.photo?.[0];
  if (!photo) return [];
  const bytes = new Uint8Array(await photo.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return [`PHOTO;ENCODING=b;TYPE=${(photo.type.split('/')[1] || 'jpeg').toUpperCase()}:${btoa(text)}`];
}

async function vcardOf(contact: Contact): Promise<string> {
  const [family, given] = [contact.familyName?.[0], contact.givenName?.[0]];
  const address = (adr: Address) => `${typed('ADR', adr)}:;;${[adr.streetAddress, adr.locality, adr.region, adr.postalCode, adr.countryName].map(safe).join(';')}`;
  const labelled = (name: string, list: Labelled[] | null) => (list ?? []).filter(({ value }) => value).map((one) => `${typed(name, one)}:${safe(one.value)}`);
  const date = (name: string, value: Date | null) => (value ? [`${name}:${new Date(value).toISOString().slice(0, 10)}`] : []);
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${safe(family)};${safe(given)};;;`,
    `FN:${safe(nameOf(contact))}`,
    ...(contact.org?.[0] ? [`ORG:${safe(contact.org[0])}`] : []),
    ...labelled('TEL', contact.tel),
    ...labelled('EMAIL', contact.email),
    ...(contact.adr ?? []).map(address),
    ...(contact.note ?? []).map((note) => `NOTE:${safe(note)}`),
    ...date('BDAY', contact.bday),
    ...date('ANNIVERSARY', contact.anniversary),
    ...(contact.category?.includes('favorite') ? ['CATEGORIES:favorite'] : []),
    ...(await photoLine(contact)),
    'END:VCARD',
  ].map(fold).join('\r\n');
}

/** `Ada_Lovelace.vcf`, or `contacts.vcf` for several. */
export async function writeVcards(contacts: Contact[]): Promise<File> {
  const cards: string[] = [];
  for (const contact of contacts) cards.push(await vcardOf(contact));
  const name = contacts.length === 1 ? nameOf(contacts[0]!).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'contact' : 'contacts';
  return new File([`${cards.join('\r\n')}\r\n`], `${name}.vcf`, { type: 'text/vcard' });
}
