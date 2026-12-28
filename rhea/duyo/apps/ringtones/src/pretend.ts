import { pretendActivity, pretendWhereNeeded } from '#kit/pretend.js';

export function pretendTones(page: string): void {
  const phone = pretendWhereNeeded({ 'dialer.ringtone.id': 'sdcard:Ringtones/Harbour.ogg', 'dialer.ringtone.default.id': 'builtin:ringtone/ringer_firefox' });
  if (!phone) return;
  phone.files.set('Ringtones/Harbour.ogg', new Blob(['x'], { type: 'audio/ogg' }));
  const song = { blobs: [new Blob(['x'], { type: 'audio/ogg' })], filenames: ['song.ogg'], metadata: [{ title: 'Northern Lights', artist: 'The Feathers' }] };
  const asked = { pick: ['pick', { type: 'ringtone', allowNone: true, currentToneID: 'builtin:ringtone/ringer_cunning' }], manage: ['configure', { target: 'ringtone' }], share: ['share', song] }[page]!;
  phone.answerActivity = () => ({ blob: song.blobs[0], name: 'music/song.ogg', metadata: song.metadata[0] });
  phone.send('activity', pretendActivity(asked[0] as string, asked[1] as Record<string, unknown>));
}
