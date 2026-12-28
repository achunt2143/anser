import { pretendActivity, pretendWhereNeeded, type PretendPhone } from '#kit/pretend.js';

const SONGS: Array<[title: string, artist: string, album: string, hue: number]> = [
  ['Low Tide', 'The Skeins', 'Long Way North', 200], ['Geese', 'The Skeins', 'Long Way North', 200], ['Harbour Lights', 'The Skeins', 'Long Way North', 200],
  ['Émile', 'Anna Voss', 'Rooms', 20], ['Kitchen', 'Anna Voss', 'Rooms', 20], ['Attic', 'Anna Voss', 'Rooms', 20],
  ['Circuit', 'Moth & Lamp', 'Night Shift', 280], ['Night Shift', 'Moth & Lamp', 'Night Shift', 280], ['Paper Boats', 'Ines Calder', 'Paper Boats', 120],
];

/** A tone of some seconds with what it says about itself, as an MP3 player would find it in an ID3 tag. */
async function song([title, artist, album, hue]: (typeof SONGS)[number], track: number, seconds = 12): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 500;
  const context = canvas.getContext('2d')!;
  context.fillStyle = `hsl(${hue} 60% 30%)`;
  context.fillRect(0, 0, 500, 500);
  context.fillStyle = `hsl(${hue + 200} 90% 65%)`;
  context.beginPath();
  context.arc(320, 180, 70, 0, 7);
  context.fill();
  context.fillStyle = `hsl(${hue - 25} 70% 30%)`;
  context.fillRect(0, 330, 500, 170);
  const cover = new Uint8Array(await (await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/jpeg'))).arrayBuffer());
  const letters = (text: string) => [...new TextEncoder().encode(text)];
  const big = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  const frame = (name: string, body: ArrayLike<number>) => [...letters(name), ...big(body.length), 0, 0, ...Array.from(body)];
  const frames = [...frame('TIT2', [3, ...letters(title)]), ...frame('TPE1', [3, ...letters(artist)]), ...frame('TALB', [3, ...letters(album)]), ...frame('TRCK', [3, ...letters(String(track))]), ...frame('APIC', [0, ...letters('image/jpeg'), 0, 3, 0, ...cover])];
  const rate = 8000;
  const samples = new Uint8Array(rate * seconds).map((_, at) => 128 + 40 * Math.sin((at / rate) * (220 + hue) * 2 * Math.PI));
  const little = (value: number, bytes = 4) => big(value).reverse().slice(0, bytes);
  const wave = [...letters('RIFF'), ...little(36 + samples.length), ...letters('WAVEfmt '), ...little(16), ...little(1, 2), ...little(1, 2), ...little(rate), ...little(rate), ...little(1, 2), ...little(8, 2), ...letters('data'), ...little(samples.length)];
  return new Blob([new Uint8Array([...letters('ID3'), 3, 0, 0, ...[21, 14, 7, 0].map((by) => (frames.length >> by) & 127), ...frames]), new Uint8Array(wave), samples], { type: 'audio/mpeg' });
}

async function filled(): Promise<PretendPhone | null> {
  const phone = pretendWhereNeeded();
  if (!phone) return null;
  for (const [at, one] of SONGS.entries()) {
    const name = `/sdcard/Music/${one[2]}/${one[0]}.mp3`;
    phone.files.set(name, new File([await song(one, (at % 3) + 1)], name, { type: 'audio/mpeg', lastModified: Date.now() - at * 86_400_000 }));
  }
  return phone;
}

export const pretendSongs = async (): Promise<void> => void (await filled());
export const pretendPick = async (): Promise<void> => (await filled())?.send('activity', pretendActivity('pick', { type: 'audio/*' }));
export async function pretendOpen(): Promise<void> {
  pretendWhereNeeded()?.send('activity', pretendActivity('open', { type: 'audio/mpeg', blob: await song(SONGS[0]!, 1), filename: 'Low Tide.mp3', allowSave: true }));
}
