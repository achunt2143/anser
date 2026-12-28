import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import { card, imei } from '#kit/mobile.js';
import spec from './More.view.json';
import type { CodeBehind } from './More.view.gen.js';

const KEPT = {
  'OS Version': 'deviceinfo.os',
  'Hardware Manufacturer': 'deviceinfo.product_manufacturer',
  'Hardware Platform': 'deviceinfo.hardware',
  'Hardware Revision': 'deviceinfo.product_device',
  'MAC Address': 'deviceinfo.mac',
  'Bluetooth Address': 'deviceinfo.bt_address',
  'Build Number': 'deviceinfo.build_number',
  'Platform Version': 'deviceinfo.platform_version',
  'Build Identifier': 'deviceinfo.platform_build_id',
  'Update Channel': 'app.update.channel',
};

/** What the phone knows of itself; nothing where it does not. */
export default view(spec, {
  async create() {
    this.inherited();
    const kept = await Promise.all(Object.entries(KEPT).map(async ([label, name]) => [label, await settings.get(name, '')] as const));
    const facts = [...kept, ['IMEI', await imei()] as const, ['ICCID', card()?.iccInfo?.iccid ?? ''] as const].filter(([, value]) => value);
    if (this.destroyed) return;
    this.$.rows.createComponents(facts.map(([content, detail]) => ({ kind: 'rhea.Item', content, detail: String(detail), attributes: { role: 'listitem' } })));
  },
} satisfies CodeBehind & Record<string, unknown>);
