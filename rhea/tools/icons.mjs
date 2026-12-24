#!/usr/bin/env node
/* Draws Rhea's app icons:  node tools/icons.mjs   -> skin/icons/*.svg
 * Every icon is the same rounded tile with one white shape on it. */
import fs from 'node:fs';
const out = new URL('../skin/icons/', import.meta.url).pathname;

// A superellipse: softer than a rounded rectangle.
const tile = (() => {
  const c = 142, r = 134, n = 4.6, points = [];
  for (let i = 0; i < 120; i++) {
    const t = i / 120 * 2 * Math.PI, x = Math.cos(t), y = Math.sin(t);
    points.push([c + r * Math.sign(x) * Math.abs(x) ** (2 / n),
      c + r * Math.sign(y) * Math.abs(y) ** (2 / n)]
      .map(v => v.toFixed(1)).join(' '));
  }
  return `M${points.join('L')}Z`;
})();

const line = 'fill="none" stroke="#fff" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"';
const W = 'fill="#fff"';
const icons = {
  dialer: ['#2fc479', '#0f9d5c',
    `<path ${W} d="M104 78c6-6 15-5 20 2l14 21c4 6 3 14-3 19l-9 8c7 14 17 24 31 31l8-9c5-6 13-7 19-3l21 14c7 5 8 14 2 20l-11 11c-8 8-20 10-31 6-37-14-66-43-80-80-4-11-2-23 6-31z"/>`],
  sms: ['#35b9e9', '#1488c9',
    `<path ${W} d="M94 82h96c16 0 28 12 28 28v52c0 16-12 28-28 28h-46l-34 27c-4 3-9 0-9-5v-22h-7c-16 0-28-12-28-28v-52c0-16 12-28 28-28z"/><g fill="#1f98d6"><circle cx="107" cy="137" r="10"/><circle cx="142" cy="137" r="10"/><circle cx="177" cy="137" r="10"/></g>`],
  contacts: ['#12b5a6', '#088073',
    `<circle ${W} cx="142" cy="109" r="34"/><path ${W} d="M78 206c0-33 28-52 64-52s64 19 64 52c0 6-4 10-10 10H88c-6 0-10-4-10-10z"/>`],
  email: ['#ff9a4d', '#ea6a16',
    `<rect ${W} x="66" y="88" width="152" height="112" rx="24"/><path d="M82 112l49 40c7 5 15 5 22 0l49-40" fill="none" stroke="#f07d2c" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`],
  search: ['#6b7bff', '#3a4bd8',
    `<circle cx="142" cy="142" r="68" ${line}/><path ${line} d="M74 142h136M142 74c40 42 40 94 0 136M142 74c-40 42-40 94 0 136"/>`],
  camera: ['#4a4e5c', '#24262f',
    `<path ${W} d="M121 78h42c6 0 11 3 14 8l8 13h11c15 0 26 11 26 26v53c0 15-11 26-26 26H88c-15 0-26-11-26-26v-53c0-15 11-26 26-26h11l8-13c3-5 8-8 14-8z"/><circle cx="142" cy="149" r="31" fill="#33363f"/><circle cx="142" cy="149" r="17" fill="#8b9cff"/>`],
  gallery: ['#ffc23d', '#f29a0a',
    `<rect ${W} x="70" y="74" width="144" height="136" rx="28"/><circle cx="112" cy="115" r="14" fill="#f6a81d"/><path d="M84 186l37-38c6-6 14-6 20 0l13 13 16-17c6-6 15-6 21 0l23 25v11c0 9-7 16-16 16H98c-9 0-14-4-14-10z" fill="#f6a81d"/>`],
  music: ['#f0568f', '#cf2468',
    `<path ${W} d="M117 92c0-7 5-13 12-14l58-11c8-2 15 4 15 12v93c0 17-14 30-31 30s-29-10-29-24 13-25 29-25c4 0 8 1 11 2v-50l-45 9v75c0 17-14 30-31 30s-29-10-29-24 13-25 29-25c4 0 8 1 11 2z"/>`],
  video: ['#a267f0', '#7336cf',
    `<rect ${W} x="60" y="88" width="116" height="108" rx="26"/><path ${W} d="M190 126l25-18c6-4 13 0 13 7v54c0 7-7 11-13 7l-25-18z"/><path d="M103 121c0-6 7-10 12-7l33 21c5 3 5 10 0 13l-33 21c-5 3-12 0-12-7z" fill="#8748dd"/>`],
  calendar: ['#fbfbfd', '#e4e6ee',
    `<path fill="#ee5a4f" d="M8 98C10 40 34 10 100 8h84c66 2 90 32 92 90z"/><g fill="#fff"><circle cx="98" cy="54" r="11"/><circle cx="186" cy="54" r="11"/></g><g fill="#3b3e4a"><rect x="76" y="130" width="34" height="34" rx="10"/><rect x="125" y="130" width="34" height="34" rx="10"/><rect x="174" y="130" width="34" height="34" rx="10"/><rect x="76" y="180" width="34" height="34" rx="10"/><rect x="125" y="180" width="34" height="34" rx="10" fill="#ee5a4f"/></g>`],
  clock: ['#2b2e3a', '#15161c',
    `<circle ${W} cx="142" cy="142" r="82"/><path d="M142 92v50l32 22" fill="none" stroke="#23252e" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/><circle cx="142" cy="142" r="9" fill="#ee5a4f"/>`],
  settings: ['#9aa0b2', '#666c80',
    `<g ${line}><path d="M72 104h70M196 104h16M72 180h16M142 180h70"/><circle cx="169" cy="104" r="22"/><circle cx="115" cy="180" r="22"/></g>`],
  fm: ['#ff7a66', '#dd3f3f',
    `<g ${line}><path d="M96 188c-26-26-26-66 0-92M188 96c26 26 26 66 0 92M118 166c-13-13-13-35 0-48M166 118c13 13 13 35 0 48"/></g><circle ${W} cx="142" cy="142" r="15"/>`],
  costcontrol: ['#3cc3b2', '#17897f',
    `<g ${W}><rect x="76" y="146" width="32" height="62" rx="14"/><rect x="126" y="76" width="32" height="132" rx="14"/><rect x="176" y="112" width="32" height="96" rx="14"/></g>`]
};

for (const [name, [top, bottom, shape]] of Object.entries(icons)) {
  fs.writeFileSync(`${out}${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="284" height="284" viewBox="0 0 284 284"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient><clipPath id="c"><path d="${tile}"/></clipPath></defs><path d="${tile}" fill="url(#g)"/><g clip-path="url(#c)">${shape}</g></svg>\n`);
}
console.log(`${Object.keys(icons).length} icons`);
