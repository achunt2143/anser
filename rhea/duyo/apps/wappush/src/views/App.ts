import { activity, onMessage, type Stack } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { deleteByTimestamp } from '../db.js';
import { createManager, messageTitle, type NotificationMessage } from '../manager.js';
import { isExpired, parseProvisioningDoc, type IncomingWapPush, type ProvisionedApn, type StoredWapMessage } from '../parse.js';
import { provisionApns } from '../store.js';
import './ApnRow.js';
import './DetailRow.js';
import './Details.js';
import { apnDetailRows } from './Details.js';
import './Pin.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    this.current = null as StoredWapMessage | null;
    this.apns = [] as ProvisionedApn[];
    this.processed = false;
    this.openingLink = false;
    this.href = '';

    const manager = createManager({
      showMessage: (message, expired = false) => this.present(message, expired),
      updateIfShowing: (message) => {
        const shown = this.current as StoredWapMessage | null;
        if (shown && shown.type === 'text/vnd.wap.si' && shown.timestamp === message.timestamp) {
          this.present(message, isExpired(message));
        }
      },
      closeIfShowing: (timestamp) => {
        const shown = this.current as StoredWapMessage | null;
        if (shown && shown.timestamp === String(timestamp)) manager.scheduleClose();
      },
    });
    this.manager = manager;
    this.onDestroy(() => manager.destroy());

    onMessage<IncomingWapPush>('wappush-received', (message) => void manager.receive(message));
    onMessage<NotificationMessage>('notification', (event) => void manager.onNotification(event));
  },

  present(message: StoredWapMessage | null, expired: boolean) {
    (this.$.stack as Stack).clear();
    this.$.installDialog.setOpen(false);
    this.$.quitDialog.setOpen(false);
    this.$.finishDialog.setOpen(false);
    this.processed = false;

    if (!message || expired) {
      this.current = message;
      this.href = '';
      this.$.header.setContent('WAP Push message');
      this.$.next.setShowing(false);
      this.$.cpPage.setShowing(false);
      this.$.messagePage.setShowing(true);
      this.$.messageText.setContent('This message has expired');
      this.$.linkWrap.setShowing(false);
      return;
    }

    this.current = message;
    if (message.type === 'text/vnd.wap.connectivity-xml') {
      this.href = '';
      this.$.header.setContent(messageTitle(message));
      this.$.next.setShowing(false);
      this.$.messagePage.setShowing(false);
      this.$.cpPage.setShowing(false);
      this.$.installDialog.setOpen(true);
      return;
    }

    this.href = message.href ?? '';
    this.$.header.setContent(messageTitle(message));
    this.$.next.setShowing(false);
    this.$.cpPage.setShowing(false);
    this.$.messagePage.setShowing(true);
    this.$.messageText.setContent(message.text ?? '');
    this.$.messageText.setShowing(Boolean(message.text));
    this.$.link.setContent(this.href as string);
    this.$.linkWrap.setShowing(Boolean(this.href));
  },

  installAccepted() {
    const message = this.current as StoredWapMessage | null;
    if (!message?.provisioning) return true;
    const apns = parseProvisioningDoc(message.provisioning.provisioningDoc);
    this.apns = apns;
    if (apns.length === 0) {
      this.$.finishDialog.setContent('The configuration message you received does not have valid APNs.');
      this.$.finishDialog.setOpen(true);
      return true;
    }

    this.$.header.setContent(messageTitle(message));
    this.$.next.setShowing(true);
    this.$.messagePage.setShowing(false);
    this.$.cpPage.setShowing(true);

    if (apns.length > 1) {
      this.$.singleDetails.setShowing(false);
      this.$.apnList.setShowing(true);
      this.$.apnList.setItems(
        apns.map((apn, index) => ({
          id: index,
          carrier: apn.carrier || apn.apn || `APN ${index + 1}`,
          detail: [apn.apn, apn.types.join(', ')].filter(Boolean).join(' · '),
        })),
      );
    } else {
      this.$.apnList.setShowing(false);
      this.$.singleDetails.setShowing(true);
      this.$.singleDetails.setItems(apnDetailRows(apns[0]!));
    }
    return true;
  },

  installCancelled() {
    (this.manager as ReturnType<typeof createManager>).scheduleClose();
    return true;
  },

  apnTapped(sender: Component) {
    const index = (sender.get('item') as { id: number }).id;
    const apn = (this.apns as ProvisionedApn[])[index];
    const message = this.current as StoredWapMessage | null;
    if (!apn || !message) return true;
    (this.$.stack as Stack).push(
      {
        kind: 'WapPush.Details',
        heading: messageTitle(message),
        rows: apnDetailRows(apn),
      } as never,
      this,
    );
    return true;
  },

  nextTapped() {
    const message = this.current as StoredWapMessage | null;
    const auth = message?.provisioning?.authInfo;
    if (!message || !auth) return true;
    (this.$.stack as Stack).push(
      {
        kind: 'WapPush.Pin',
        heading: messageTitle(message),
        needsPin: auth.sec !== 'NETWPIN',
        authInfo: auth,
        onAccepted: 'pinAccepted',
        onFatal: 'pinFatal',
      } as never,
      this,
    );
    return true;
  },

  async pinAccepted() {
    const message = this.current as StoredWapMessage | null;
    if (!message) return true;
    this.processed = true;
    await provisionApns(this.apns as ProvisionedApn[], message.serviceId);
    (this.manager as ReturnType<typeof createManager>).clearNotice(message.timestamp);
    await deleteByTimestamp(message.timestamp).catch(() => undefined);
    this.$.finishDialog.setContent('APN(s) saved.');
    this.$.finishDialog.setOpen(true);
    return true;
  },

  pinFatal(_sender: Component, event: Record<string, unknown>) {
    this.$.finishDialog.setContent(String(event['value'] ?? 'There was an error while authenticating the sender of the message.'));
    this.$.finishDialog.setOpen(true);
    return true;
  },

  closeTapped() {
    const message = this.current as StoredWapMessage | null;
    if (message?.type === 'text/vnd.wap.connectivity-xml' && !this.processed) {
      this.$.quitDialog.setOpen(true);
      return true;
    }
    (this.manager as ReturnType<typeof createManager>).scheduleClose();
    return true;
  },

  quitConfirmed() {
    const message = this.current as StoredWapMessage | null;
    void (this.manager as ReturnType<typeof createManager>).discardAndClose(message?.timestamp ?? null);
    return true;
  },

  quitCancelled() {
    return true;
  },

  finishTapped() {
    (this.manager as ReturnType<typeof createManager>).scheduleClose();
    return true;
  },

  async linkTapped() {
    const url = this.href as string;
    if (!url || this.openingLink) return true;
    this.openingLink = true;
    try {
      await activity('view', { type: 'url', url });
    } catch {
      // Cancelled or unhandled URL activity resets the guard either way.
    } finally {
      this.openingLink = false;
    }
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
