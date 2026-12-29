import { view } from '@duyojs/duyo';

import type { ProvisionedApn } from '../parse.js';
import './DetailRow.js';
import type { DetailEntry } from './DetailRow.js';
import spec from './Details.view.json';
import type { CodeBehind } from './Details.view.gen.js';

const AUTH_NAMES: Record<string, string> = { '1': 'PAP', '2': 'CHAP' };

export function apnDetailRows(apn: ProvisionedApn): DetailEntry[] {
  const pairs: Array<[string, string | undefined]> = [
    ['Name', apn.carrier],
    ['APN', apn.apn],
    ['Proxy', apn.proxy],
    ['Port', apn.port],
    ['Username', apn.user],
    ['Password', apn.password],
    ['MMSC', apn.mmsc],
    ['MMS Proxy', apn.mmsproxy],
    ['MMS Port', apn.mmsport],
    ['Authentication Type', apn.authtype ? (AUTH_NAMES[apn.authtype] ?? apn.authtype) : undefined],
    ['APN Type', apn.types?.length ? apn.types.join(', ') : undefined],
  ];
  return pairs
    .filter((pair): pair is [string, string] => Boolean(pair[1]))
    .map(([label, value]) => ({ id: label, label, value }));
}

export default view(spec, {
  create() {
    this.inherited();
    this.$.header.setContent(this['heading'] as string);
    this.$.list.setItems(this['rows'] as DetailEntry[]);
  },
  backTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
