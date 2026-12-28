import { pretendActivity, pretendWhereNeeded } from '#kit/pretend.js';

/** A short film that nobody made: a ball over the sea. */
async function film(hue: number, seconds: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [640, 360];
  const context = canvas.getContext('2d')!;
  const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: 'video/webm' });
  const parts: Blob[] = [];
  recorder.ondataavailable = ({ data }) => parts.push(data);
  const done = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start();
  const began = performance.now();
  await new Promise<void>((resolve) => {
    const draw = () => {
      const at = (performance.now() - began) / 1000;
      if (at > seconds) return resolve();
      context.fillStyle = `hsl(${hue} 60% 30%)`;
      context.fillRect(0, 0, 640, 360);
      context.fillStyle = `hsl(${hue + 60} 90% 70%)`;
      context.beginPath();
      context.arc(60 + at * 150, 130 + 60 * Math.sin(at * 4), 36, 0, 7);
      context.fill();
      context.fillStyle = `hsl(${hue + 20} 60% 20%)`;
      context.fillRect(0, 240, 640, 120);
      setTimeout(draw, 40);
    };
    draw();
  });
  recorder.stop();
  await done;
  return new Blob(parts, { type: 'video/webm' });
}

export async function pretendFilms(): Promise<void> {
  const phone = pretendWhereNeeded();
  if (!phone) return;
  const films: Array<readonly [string, Blob]> = await Promise.all(['Ferry to the island', 'Regatta', 'Low tide', 'The old lighthouse in winter'].map((title, at) => film(at * 85, 1.5 + at * 0.4).then((blob) => [`/sdcard/Movies/${title}.webm`, blob] as const)));
  films.push(['/sdcard/DCIM/100MZLLA/VID_0007.webm', films[0]![1]]);
  for (const [at, [name, blob]] of films.entries()) phone.files.set(name, new File([blob], name, { type: 'video/webm', lastModified: Date.now() - at * 11 * 86_400_000 }));
  phone.files.set('/sdcard/Movies/Low tide.vtt', new Blob(['WEBVTT\n\n00:00.000 --> 00:09.000\nA ball over the sea'], { type: 'text/vtt' }));
  if (location.hash === '#pick') phone.send('activity', pretendActivity('pick', { type: 'video/*' }));
}

export async function pretendView(): Promise<void> {
  pretendWhereNeeded()?.send('activity', pretendActivity('open', { type: 'video/webm', blob: await film(200, 2), filename: 'Low tide.webm', allowSave: true }));
}
