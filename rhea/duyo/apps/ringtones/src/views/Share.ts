import { onActivity, type Activity } from '#kit';
import { view } from '@duyojs/duyo';

import './Create.js';
import type { Song } from './Create.js';
import spec from './Share.view.json';
import type { CodeBehind } from './Share.view.gen.js';

type Asked = Activity<{ blobs: Blob[]; filenames?: string[]; metadata?: Array<NonNullable<Song['metadata']>> }>;

/** share.html: another app hands over a song to make a ringtone of. */
export default view(spec, {
  create() {
    this.inherited();
    onActivity<Asked['source']['data']>((activity) => {
      this.activity = activity;
      const { blobs, filenames, metadata } = activity.source.data;
      this.$.form.setSong({ blob: blobs[0], name: filenames?.[0], metadata: metadata?.[0] });
    });
  },
  created(_sender, event) {
    this.$.toast.say((event['value'] as { standard: boolean }).standard ? 'Ringtone set as default.' : 'New ringtone created.');
    setTimeout(() => (this.activity as Asked).postResult({}), 1500);
    return true;
  },
  closed() {
    (this.activity as Asked | undefined)?.postError('cancelled');
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
