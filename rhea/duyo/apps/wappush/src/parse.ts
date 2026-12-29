import type { AuthInfo } from './auth.js';

export type WapPushType = 'text/vnd.wap.si' | 'text/vnd.wap.sl' | 'text/vnd.wap.connectivity-xml';

export interface IncomingWapPush {
  contentType: string;
  content: string;
  sender: string;
  serviceId?: number;
  authInfo?: AuthInfo;
}

export interface ProvisioningPayload {
  provisioningDoc: string;
  authInfo: AuthInfo;
}

export interface StoredWapMessage {
  type: WapPushType;
  sender: string;
  serviceId: number;
  timestamp: string;
  href?: string;
  id?: string;
  created?: number;
  expires?: number;
  text?: string;
  action?: string;
  provisioning?: ProvisioningPayload;
}

export interface ProvisionedApn {
  _id?: string;
  NAPID?: string;
  carrier?: string;
  apn?: string;
  authtype?: string;
  user?: string;
  password?: string;
  proxy?: string;
  port?: string;
  mmsproxy?: string;
  mmsport?: string;
  mmsc?: string;
  types: Array<'default' | 'mms'>;
  'TO-NAPID'?: string[];
}

const AUTHTYPE_MAPPING: Record<string, string> = { PAP: '1', CHAP: '2' };
const TYPE_MAPPING: Record<string, 'default' | 'mms'> = { w2: 'default', w4: 'mms' };

export const isExpired = (message: Pick<StoredWapMessage, 'expires'>, now = Date.now()): boolean =>
  Boolean(message.expires && message.expires < now);

/** Parses an incoming SI, SL or OMA Client Provisioning message. Malformed or unauthenticated ones return `null`. */
export function parseMessage(incoming: IncomingWapPush, timestamp = Date.now()): StoredWapMessage | null {
  const { contentType, content, sender, serviceId = 0, authInfo } = incoming;
  const base = { sender: sender || 'Operator', serviceId, timestamp: String(timestamp) };

  if (contentType === 'text/vnd.wap.si') {
    const doc = new DOMParser().parseFromString(content, 'text/xml');
    const node = doc.querySelector('indication');
    if (!node) return null;
    const out: StoredWapMessage = { ...base, type: contentType, text: node.textContent ?? '' };
    const href = node.getAttribute('href');
    if (href !== null) out.href = href;
    const created = node.getAttribute('created');
    if (created !== null) out.created = new Date(created).getTime();
    const expires = node.getAttribute('si-expires');
    if (expires !== null) out.expires = new Date(expires).getTime();
    out.action = node.getAttribute('action') ?? 'signal-medium';
    const siId = node.getAttribute('si-id');
    if (siId !== null) out.id = siId;
    else if (out.action === 'delete') return null;
    else if (out.href) out.id = out.href;
    return out;
  }

  if (contentType === 'text/vnd.wap.sl') {
    const doc = new DOMParser().parseFromString(content, 'text/xml');
    const node = doc.querySelector('sl');
    if (!node) return null;
    return {
      ...base,
      type: contentType,
      href: node.getAttribute('href') ?? '',
      action: node.getAttribute('action') ?? 'execute-low',
    };
  }

  if (contentType === 'text/vnd.wap.connectivity-xml') {
    if (!authInfo || (authInfo.checked && !authInfo.pass)) return null;
    return {
      ...base,
      type: contentType,
      text: 'Configuration message received',
      provisioning: { provisioningDoc: content, authInfo },
    };
  }

  return null;
}

const parmValue = (root: Element, name: string): string | undefined =>
  root.querySelector(`parm[name="${name}"]`)?.getAttribute('value') ?? undefined;

/** Extracts browser (`w2`) and MMS (`w4`) APNs from an OMA Client Provisioning XML document. */
export function parseProvisioningDoc(xml: string): ProvisionedApn[] {
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const applications = [...doc.querySelectorAll('characteristic[type="APPLICATION"]')];
  const napDefs = [...doc.querySelectorAll('characteristic[type="NAPDEF"]')];
  const pxLogicals = [...doc.querySelectorAll('characteristic[type="PXLOGICAL"]')];

  const findNapDef = (id: string) =>
    napDefs.find((node) => [...node.querySelectorAll('parm[name="NAPID"]')].some((parm) => parm.getAttribute('value') === id));

  const findPxPhysicals = (proxyId: string) => {
    const logical = pxLogicals.find((node) =>
      [...node.querySelectorAll('parm[name="PROXY-ID"]')].some((parm) => parm.getAttribute('value') === proxyId),
    );
    return logical ? [...logical.querySelectorAll('characteristic[type="PXPHYSICAL"]')] : [];
  };

  const parseNap = (node: Element, kind: 'default' | 'mms'): ProvisionedApn => {
    const apn: ProvisionedApn = { types: [kind] };
    const napId = parmValue(node, 'NAPID');
    if (napId !== undefined) apn.NAPID = napId;
    const carrier = parmValue(node, 'NAME');
    if (carrier !== undefined) apn.carrier = carrier;
    const address = parmValue(node, 'NAP-ADDRESS');
    if (address !== undefined) apn.apn = address;

    const auth = node.querySelector('characteristic[type="NAPAUTHINFO"]');
    if (auth) {
      const mapped = AUTHTYPE_MAPPING[parmValue(auth, 'AUTHTYPE') ?? ''];
      if (mapped) apn.authtype = mapped;
      const user = parmValue(auth, 'AUTHNAME');
      if (user !== undefined) apn.user = user;
      const password = parmValue(auth, 'AUTHSECRET');
      if (password !== undefined) apn.password = password;
    }
    return apn;
  };

  const apns: ProvisionedApn[] = [];
  const proxies: Array<Record<string, unknown> & { 'TO-NAPID': string[] }> = [];

  for (const appNode of applications) {
    const appId = parmValue(appNode, 'APPID') ?? '';
    const mappedType = TYPE_MAPPING[appId];
    if (!mappedType) continue;
    const toProxies = [...appNode.querySelectorAll('parm[name="TO-PROXY"]')];
    const toNapIds = [...appNode.querySelectorAll('parm[name="TO-NAPID"]')];
    const addr = parmValue(appNode, 'ADDR');

    for (const proxyRef of toProxies) {
      const proxyId = proxyRef.getAttribute('value');
      if (!proxyId) continue;
      for (const physical of findPxPhysicals(proxyId)) {
        const isMms = mappedType === 'mms';
        const proxyObj: Record<string, unknown> & { 'TO-NAPID': string[] } = { 'TO-NAPID': [] };
        const pxAddr = parmValue(physical, 'PXADDR');
        if (pxAddr !== undefined) proxyObj[isMms ? 'mmsproxy' : 'proxy'] = pxAddr;
        const napRef = parmValue(physical, 'TO-NAPID');
        if (napRef !== undefined) proxyObj['TO-NAPID'].push(napRef);
        for (const port of physical.querySelectorAll('characteristic[type="PORT"]')) {
          const portNum = parmValue(port, 'PORTNBR');
          if (portNum !== undefined) proxyObj[isMms ? 'mmsport' : 'port'] = portNum;
        }
        proxies.push(proxyObj);
        for (const targetNap of proxyObj['TO-NAPID']) {
          const napNode = findNapDef(targetNap);
          if (!napNode) continue;
          const apn = parseNap(napNode, mappedType);
          if (isMms && addr) apn.mmsc = addr;
          apns.push(apn);
        }
      }
    }

    for (const napRef of toNapIds) {
      const toNapId = napRef.getAttribute('value');
      if (!toNapId) continue;
      const napNode = findNapDef(toNapId);
      if (!napNode) continue;
      const apn = parseNap(napNode, mappedType);
      if (mappedType === 'mms' && addr) apn.mmsc = addr;
      apns.push(apn);
    }
  }

  for (const proxy of proxies) {
    for (const toNapId of proxy['TO-NAPID']) {
      const match = apns.find((apn) => apn.NAPID === toNapId);
      if (match) Object.assign(match, proxy);
    }
  }
  return apns;
}
