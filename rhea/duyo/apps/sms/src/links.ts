/** Finds what can be opened in a message: web addresses, e-mail addresses and numbers to call. */
export interface Part {
  text: string;
  link?: { kind: 'url' | 'email' | 'phone'; to: string };
}

// Without `https://` only names that end like a web address, or "tomorrow.Then" would be one.
const ENDINGS = 'com|org|net|edu|gov|mil|int|info|biz|name|mobi|museum|travel|app|dev|page|online|site|shop|xyz|[a-z]{2}';
const EMAIL = '[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+';
const URL = `(?:https?:\\/\\/[^\\s<>"]+|(?<![\\w@.-])(?:[\\w-]+\\.)+(?:${ENDINGS})(?![\\w-]|\\.\\w)(?::\\d{1,5})?(?:\\/[^\\s<>"]*)?)`;
const PHONE = '(?<![\\w+/.-])(?:\\+\\d{1,4}[ .()-]{0,3}|\\()?\\d[\\d .()/-]{2,20}\\d(?![\\w/-])';
const ANY = new RegExp(`(${EMAIL})|(${URL})|(${PHONE})`, 'gi');

export function partsOf(text: string): Part[] {
  const parts: Part[] = [];
  let from = 0;
  const plain = (to: number) => to > from && parts.push({ text: text.slice(from, to) });
  for (const match of text.matchAll(ANY)) {
    const [found, email, url, number] = match;
    let end = found;
    let link: Part['link'];
    if (email) link = { kind: 'email', to: email };
    else if (url) {
      // The sentence goes on after it.
      end = url.replace(/[.,;:!?'"]+$/, '');
      if (end.endsWith(')') && !end.includes('(')) end = end.slice(0, -1);
      if (/^[a-z]+\.[A-Z]/.test(end)) continue;
      link = { kind: 'url', to: /^https?:/i.test(end) ? end : `http://${end}` };
    } else if (number) {
      const digits = number.replace(/\D/g, '');
      // Neither a year, a date nor an amount.
      if (digits.length < 5 || digits.length > 15 || /^\d{1,4}[.\-/]\d{1,2}[.\-/]\d{1,4}$/.test(number) || /^\d{1,3}([.,]\d{3})+$/.test(number)) continue;
      link = { kind: 'phone', to: number };
    }
    plain(match.index);
    parts.push({ text: end, ...(link ? { link } : {}) });
    from = match.index + end.length;
  }
  plain(text.length);
  return parts;
}
