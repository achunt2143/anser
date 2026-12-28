import { pretendActivity, pretendWhereNeeded } from '#kit/pretend.js';

/** A picture that was never taken: hills under a sky of some colour. */
function hills(hue: number, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, `hsl(${hue} 60% 35%)`);
  sky.addColorStop(1, `hsl(${hue + 40} 80% 75%)`);
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  context.fillStyle = `hsl(${hue + 50} 95% 85%)`;
  context.beginPath();
  context.arc(width * (0.2 + (hue % 7) / 10), height * 0.35, height * 0.09, 0, 7);
  context.fill();
  for (let ridge = 0; ridge < 4; ridge++) {
    context.fillStyle = `hsl(${hue + 130} ${35 - ridge * 4}% ${42 - ridge * 9}%)`;
    context.beginPath();
    context.moveTo(0, height);
    for (let x = 0; x <= width; x += 8) context.lineTo(x, height * (0.55 + ridge * 0.1) + Math.sin(x / (width / (3 + ridge)) + hue + ridge * 2) * height * 0.06);
    context.lineTo(width, height);
    context.fill();
  }
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.9));
}

export async function pretendPhotos(): Promise<void> {
  const phone = pretendWhereNeeded();
  if (!phone) return;
  const many = Number(new URLSearchParams(location.search).get('many') ?? 17);
  for (let at = 0; at < many; at++) {
    const upright = at % 3 === 1;
    const blob = await hills((at * 47) % 360, upright ? 900 : 1200, upright ? 1200 : 900);
    const name = `/sdcard/DCIM/100MZLLA/IMG_${String(at + 1).padStart(4, '0')}.jpg`;
    phone.files.set(name, new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() - (many - at) * 3.1 * 86_400_000 }));
  }
  if (location.hash === '#pick') phone.send('activity', pretendActivity('pick', { type: 'image/*' }));
}

export async function pretendOpen(): Promise<void> {
  pretendWhereNeeded()?.send('activity', pretendActivity('open', { type: 'image/jpeg', blob: await hills(200, 1200, 900), filename: 'lake.jpg', allowSave: true }));
}
