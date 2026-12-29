import { pretendWhereNeeded, type PretendPhone } from '#kit/pretend.js';

import { hmacSha1Hex } from './auth.js';
import type { IncomingWapPush } from './parse.js';

export const SAMPLE_CP_XML = `<?xml version="1.0"?>
<wap-provisioningdoc>
  <characteristic type="PXLOGICAL">
    <parm name="PROXY-ID" value="proxy-mms"/>
    <characteristic type="PXPHYSICAL">
      <parm name="PXADDR" value="10.12.0.10"/>
      <parm name="TO-NAPID" value="nap-mms"/>
      <characteristic type="PORT">
        <parm name="PORTNBR" value="8080"/>
      </characteristic>
    </characteristic>
  </characteristic>
  <characteristic type="NAPDEF">
    <parm name="NAPID" value="nap-net"/>
    <parm name="NAME" value="Anser Mobile Internet"/>
    <parm name="NAP-ADDRESS" value="internet.anser.example"/>
    <characteristic type="NAPAUTHINFO">
      <parm name="AUTHTYPE" value="CHAP"/>
      <parm name="AUTHNAME" value="anser"/>
      <parm name="AUTHSECRET" value=" mobile "/>
    </characteristic>
  </characteristic>
  <characteristic type="NAPDEF">
    <parm name="NAPID" value="nap-mms"/>
    <parm name="NAME" value="Anser MMS"/>
    <parm name="NAP-ADDRESS" value="mms.anser.example"/>
  </characteristic>
  <characteristic type="APPLICATION">
    <parm name="APPID" value="w2"/>
    <parm name="TO-NAPID" value="nap-net"/>
  </characteristic>
  <characteristic type="APPLICATION">
    <parm name="APPID" value="w4"/>
    <parm name="ADDR" value="http://mmsc.anser.example"/>
    <parm name="TO-PROXY" value="proxy-mms"/>
  </characteristic>
</wap-provisioningdoc>`;

export function sampleSiMessage(overrides: Partial<IncomingWapPush> = {}): IncomingWapPush {
  return {
    sender: '+15550199',
    serviceId: 0,
    contentType: 'text/vnd.wap.si',
    content:
      '<si><indication href="https://status.anser.example/account" si-id="msg-1" action="signal-high">' +
      'Your monthly statement is ready to view online.' +
      '</indication></si>',
    ...overrides,
  };
}

export function sampleCpMessage(pin = '1234', xml = SAMPLE_CP_XML): IncomingWapPush {
  const data = new TextEncoder().encode(xml);
  return {
    sender: 'Carrier Setup',
    serviceId: 0,
    contentType: 'text/vnd.wap.connectivity-xml',
    content: xml,
    authInfo: {
      sec: 'USERPIN',
      checked: false,
      pass: false,
      data,
      mac: hmacSha1Hex(pin, data),
    },
  };
}

export function pretendWapPush(): PretendPhone | null {
  const pretend = pretendWhereNeeded({
    'wap.push.enabled': true,
    'operatorvariant.mcc': ['310'],
    'operatorvariant.mnc': ['260'],
  });
  if (!pretend) return null;
  const phone = pretend;
  const kind = new URLSearchParams(location.search).get('kind');
  if (kind === 'cp') {
    Object.assign(window, {
      Notification: class extends EventTarget {
        constructor(_title: string, options?: NotificationOptions) {
          super();
          setTimeout(() => phone.send('notification', { clicked: true, tag: options?.tag }), 50);
        }
        close() {}
      },
    });
    phone.send('wappush-received', sampleCpMessage('1234'));
  } else {
    phone.send('wappush-received', sampleSiMessage());
  }
  return phone;
}
