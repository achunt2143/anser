#!/usr/bin/env node
/* Draws Rhea's app icons:  node tools/icons.mjs   -> skin/icons/*.svg
 * Each is a circle with one lighter, feather-shaped facet. The pictures are
 * redrawn from the ideas in Gaia's own icons (Apache-2.0), on a 96 grid. */
import fs from 'node:fs';
const out = new URL('../skin/icons/', import.meta.url).pathname;

const icons = {
  dialer: ['#12B76A',
    `<path d="M30 25c-6 7-5 19 5 31s23 17 32 12l-9-12c-3-1-6 0-8 2-6-3-10-8-12-14 3-1 4-4 4-7z" fill="#fff"/>`],
  sms: ['#0FA886',
    `<circle cx="68" cy="31" r="13" fill="#fff" opacity=".45"/><path d="M80 47l-9-6 6-5z" fill="#fff" opacity=".45"/><circle cx="42" cy="54" r="24" fill="#fff"/><path d="M15 82l6-24 15 18z" fill="#fff"/>`],
  contacts: ['#10AEB8',
    `<circle cx="48" cy="32" r="14" fill="#fff"/><path d="M22 66c0-10 6-17 15-19l11 11 11-11c9 2 15 9 15 19-5 8-15 13-26 13s-21-5-26-13z" fill="#fff"/><path d="M48 58l-3 12h6z" fill="#10AEB8"/>`],
  email: ['#F0690A',
    `<path d="M12 82L88 34" stroke="#FFC08A" stroke-width="3" fill="none"/><path d="M80 18L14 58l16 2z" fill="#fff"/><path d="M80 18L32 62l7 14 7-9z" fill="#E9EEF1"/><path d="M80 18L46 67l22 4z" fill="#fff"/>`],
  search: ['#26364A',
    `<circle cx="30" cy="70" r="30" fill="#52667C"/><circle cx="20" cy="60" r="5" fill="#3E5166"/><circle cx="38" cy="80" r="7" fill="#3E5166"/><g transform="rotate(45 52 44)"><path d="M46 70h12l-6 18z" fill="#FFC52E"/><path d="M36 60l8-14v20zM68 60l-8-14v20z" fill="#C42B1C"/><path d="M52 6c10 10 14 24 12 40l-4 22H44l-4-22C38 30 42 16 52 6z" fill="#F4F7F8"/><path d="M52 6c5 5 8 10 10 16H42c2-6 5-11 10-16z" fill="#E2443A"/><circle cx="52" cy="37" r="6.500" fill="#FF9500" stroke="#26364A" stroke-width="2.500"/></g>`],
  camera: ['#0C2C74',
    `<circle cx="48" cy="48" r="29" fill="none" stroke="#2E8FD6" stroke-width="2.500"/><circle cx="48" cy="48" r="20" fill="#B9C4CC"/><circle cx="48" cy="48" r="14.500" fill="#1B2126"/><circle cx="48" cy="48" r="6" fill="#3B454D"/><circle cx="48" cy="29" r="17" fill="#B04BD0" opacity=".6"/><circle cx="48" cy="69" r="10" fill="#18B4F0" opacity=".65"/>`],
  gallery: ['#2C82D2',
    `<path d="M8 50L40 14M54 88l36-38" stroke="#0A4F96" stroke-width="2.500"/><rect x="17" y="25" width="62" height="46" rx="3" fill="#12CBF5"/><path d="M17 71l24-24 14 14 9-8 15 15v3z" fill="#0F6DB8"/><circle cx="35" cy="39" r="7.500" fill="#EAFBFF"/>`],
  music: ['#D0088F',
    `<path d="M53 18l3 2v48h-5z" fill="#fff"/><ellipse cx="43.500" cy="69" rx="12.500" ry="8.500" transform="rotate(-10 43.500 69)" fill="#fff"/><path d="M56 20c3 11 14 13 14 27-4-8-9-10-14-11z" fill="#fff" opacity=".55"/>`],
  video: ['#8A1C9E',
    `<path d="M37 28c0-2 2-3 4-2l29 19c2 1 2 4 0 5L41 70c-2 1-4 0-4-2z" fill="#fff"/>`],
  calendar: ['#FF9A00',
    `<path d="M36 24l12-9 12 9" fill="none" stroke="#fff" stroke-width="2.500"/><circle cx="48" cy="14" r="4" fill="#fff"/><path d="M18 26h60v56H18z" fill="#F6F8F9"/><path d="M18 26h60v13H18z" fill="#F0DFC4"/><text x="48" y="70" text-anchor="middle" font-family="Fira Sans, sans-serif" font-size="30" font-style="italic" font-weight="300" fill="#4E6878">31</text>`],
  clock: ['#212B34',
    `<path d="M46.500 50L27 29l4-3 19 21z" fill="#fff"/><path d="M46.500 46L83 18 50 51z" fill="#fff"/><path d="M50 38L39 82" stroke="#00CAF2" stroke-width="2"/><circle cx="48" cy="48" r="3.500" fill="#fff"/>`],
  settings: ['#E3EAEE',
    `<g fill="none" stroke="#CBD6DC"><circle cx="82" cy="84" r="13" stroke-width="7"/><circle cx="82" cy="84" r="18" stroke-width="5" stroke-dasharray="5.700 5.600"/></g><circle cx="46" cy="46" r="23" fill="none" stroke="#7E97A7" stroke-width="10"/><circle cx="46" cy="46" r="30" fill="none" stroke="#7E97A7" stroke-width="6" stroke-dasharray="9.400 6.300"/>`],
  fm: ['#2C3236',
    `<path d="M0 66h96v30H0z" fill="#20262A"/><g stroke="#8B979E" stroke-width="2.500"><path d="M14 38v10M22 35v16M30 38v10M38 35v16M66 35v16M74 38v10M82 35v16"/></g><path d="M47 30l2 0 1 13-1 13h-2l-1-13z" fill="#fff"/><path d="M56 12l2.500 0 1.500 24-1.500 24H56l-1.500-24z" fill="#F56FC0"/><circle cx="30" cy="78" r="6.500" fill="#8B979E"/><circle cx="66" cy="78" r="6.500" fill="#8B979E"/>`],
  costcontrol: ['#E3EAEE',
    `<g fill="#7E97A7"><path d="M22 74l1-24h3l1 24zM34 76l1-44h3l1 44zM60 76l1-36h3l1 36zM72 74l1-14h3l1 14z"/></g><path d="M46.500 77l1.500-55h3l1.500 55z" fill="#10AEB8"/>`]
};

for (const [name, [ground, picture]] of Object.entries(icons)) {
  const facet = ['settings', 'costcontrol'].includes(name) ? 0.5 : 0.13;
  fs.writeFileSync(`${out}${name}.svg`, '<svg xmlns="http://www.w3.org/2000/svg" ' +
    'width="288" height="288" viewBox="0 0 96 96"><defs><clipPath id="c">' +
    '<circle cx="48" cy="48" r="48"/></clipPath></defs><g clip-path="url(#c)">' +
    `<rect width="96" height="96" fill="${ground}"/>` +
    `<path d="M8 96C14 58 44 20 96 0H0v96z" fill="#fff" opacity="${facet}"/>` +
    `${picture}</g></svg>\n`);
}
console.log(`${Object.keys(icons).length} icons`);
