import { view } from '@duyojs/duyo';

import type { Config, ServerConfig } from '../engine.js';
import { PORTS } from '../model.js';
import spec from './Manual.view.json';
import type { CodeBehind } from './Manual.view.gen.js';

type Safety = 'SSL' | 'STARTTLS' | 'plain';
type Side = 'in' | 'out';

const SAFETY = [
  { value: 'SSL', label: 'TLS' },
  { value: 'STARTTLS', label: 'STARTTLS' },
  { value: 'plain', label: 'None (not safe)' },
];

type Attempt = (config: Config, secrets: { password: string; outgoing?: string }) => Promise<string>;

/** Servers that nobody but the user knows. */
export default view(spec, {
  create() {
    this.inherited();
    const domain = this.address.split('@')[1] ?? '';
    this.safety = { in: 'SSL', out: 'SSL' } as Record<Side, Safety>;
    for (const side of [this.$.inSafety, this.$.outSafety]) {
      side.setOptions(SAFETY);
      side.setValue('SSL' as never);
    }
    this.$.inHost.setValue(`imap.${domain}`);
    this.$.outHost.setValue(`smtp.${domain}`);
    for (const user of [this.$.inUser, this.$.outUser]) user.setValue(this.address);
    for (const secret of [this.$.inPassword, this.$.outPassword]) secret.setValue(this.password);
    this.$.inPort.setValue(String(PORTS.imap.SSL));
    this.$.outPort.setValue(String(PORTS.smtp.SSL));
    this.typed();
  },
  type(): Config['type'] {
    return this.$.type.value as unknown as Config['type'];
  },
  ports(side: Side) {
    return side === 'out' ? PORTS.smtp : this.type() === 'pop3+smtp' ? PORTS.pop3 : PORTS.imap;
  },
  typeChosen() {
    const type = this.type();
    const sync = type === 'activesync';
    const { inHost } = this.$;
    // Only as long as nobody has written another one.
    inHost.setValue(inHost.value.replace(/^(imap|pop3?)\./, type === 'pop3+smtp' ? 'pop.' : 'imap.'));
    this.$.inSafety.setShowing(!sync);
    this.$.inPort.setShowing(!sync);
    this.$.sending.setShowing(!sync);
    this.$.inPort.setValue(String(this.ports('in')[(this.safety as Record<Side, Safety>).in]));
    this.typed();
    return true;
  },
  safetyChosen(side: Side) {
    const { value } = side === 'in' ? this.$.inSafety : this.$.outSafety;
    if ((value as unknown) === 'plain') {
      this.unsafeSide = side;
      this.$.unsafe.setOpen(true);
    } else this.setSafety(side, value as unknown as Safety);
  },
  inSafetyChosen() {
    this.safetyChosen('in');
    return true;
  },
  outSafetyChosen() {
    this.safetyChosen('out');
    return true;
  },
  unsafeConfirmed() {
    this.$.unsafe.setOpen(false);
    this.setSafety(this.unsafeSide as Side, 'plain');
    return true;
  },
  unsafeCancelled() {
    this.$.unsafe.setOpen(false);
    this.setSafety(this.unsafeSide as Side, (this.safety as Record<Side, Safety>)[this.unsafeSide as Side]);
    return true;
  },
  /** The usual port goes with it; one of the user's own stays. */
  setSafety(side: Side, to: Safety) {
    const safety = this.safety as Record<Side, Safety>;
    const port = side === 'in' ? this.$.inPort : this.$.outPort;
    const usual = this.ports(side);
    if (Number(port.value) === usual[safety[side]] || !port.value) port.setValue(String(usual[to]));
    safety[side] = to;
    (side === 'in' ? this.$.inSafety : this.$.outSafety).setValue(to as never);
    this.typed();
  },
  typed() {
    const { inHost, inUser, inPassword, inPort, outHost, outUser, outPassword, outPort } = this.$;
    const needed = [inHost, inUser, inPassword, ...(this.type() === 'activesync' ? [] : [inPort, outHost, outUser, outPassword, outPort])];
    this.$.next.setDisabled(!!this.trying || needed.some(({ value }) => !value.trim()));
    return true;
  },
  server(side: Side): ServerConfig {
    const { inHost, inUser, inPassword, inPort, outHost, outUser, outPassword, outPort } = this.$;
    const [host, user, password, port] = side === 'in' ? [inHost, inUser, inPassword, inPort] : [outHost, outUser, outPassword, outPort];
    // An address copied from a page may begin with https:// and end with a stroke.
    const hostname = host.value.trim().replace(/^\w+:\/\//, '').replace(/\/.*$/, '');
    return { hostname, port: Number(port.value), socketType: (this.safety as Record<Side, Safety>)[side], username: user.value.trim(), password: password.value, authentication: 'password-cleartext' };
  },
  async nextTapped() {
    const type = this.type();
    const incoming = this.server('in');
    const config: Config = type === 'activesync' ? { type, incoming: { server: `https://${incoming.hostname}`, username: incoming.username } } : { type, incoming, outgoing: this.server('out') };
    this.$.wrong.setShowing(false);
    this.trying = true;
    this.typed();
    this.$.busy.setShowing(true);
    const words = await (this.attempt as unknown as Attempt)(config, { password: this.$.inPassword.value, ...(type === 'activesync' ? {} : { outgoing: this.$.outPassword.value }) });
    if (this.destroyed) return;
    this.trying = false;
    this.$.busy.setShowing(false);
    this.$.wrong.setContent(words);
    this.$.wrong.setShowing(!!words);
    this.typed();
  },
} satisfies CodeBehind & Record<string, unknown>);
