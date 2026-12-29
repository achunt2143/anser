import { answer, phone, settings, type Request } from '#kit';
import { notice, takeNotices } from '#kit/notes.js';

import { deleteByTimestamp, putMessage, retrieveMessage } from './db.js';
import { isExpired, parseMessage, type IncomingWapPush, type StoredWapMessage } from './parse.js';

export interface NotificationMessage {
  clicked?: boolean;
  tag?: string;
  data?: { timestamp?: string };
}

interface SelfApp {
  launch(): void;
}

const ICON = '/style/icons/wappush.png';

/** Optional sender allowlist; empty allows every sender. */
let allowList: string[] = [];

export const setWhiteList = (senders: string[]): void => {
  allowList = [...senders];
};

export const isWhiteListed = (sender: string): boolean =>
  allowList.length === 0 || allowList.includes(sender);

export function messageTitle(message: Pick<StoredWapMessage, 'sender' | 'serviceId'>): string {
  const cards = phone<{ mozIccManager?: { iccIds?: string[] } }>().mozIccManager?.iccIds ?? [];
  return cards.length > 1 ? `(SIM ${Number(message.serviceId) + 1}) ${message.sender}` : message.sender;
}

export function notificationBody(message: StoredWapMessage): string {
  if (message.type === 'text/vnd.wap.connectivity-xml') return 'Configuration message received';
  if (message.type === 'text/vnd.wap.si') return [message.text, message.href].filter(Boolean).join(' ').trim();
  return message.href ?? '';
}

async function launchSelf(): Promise<void> {
  try {
    const getSelf = phone<{ mozApps?: { getSelf?(): Request<SelfApp> } }>().mozApps?.getSelf;
    if (getSelf) (await answer(getSelf()))?.launch?.();
  } catch {
    // In a plain browser there is no app manager to wake.
  }
}

export interface WapPushDisplay {
  showMessage(message: StoredWapMessage | null, expired?: boolean): void;
  updateIfShowing(message: StoredWapMessage): void;
  closeIfShowing(timestamp: string): void;
}

export function createManager(display: WapPushDisplay) {
  let enabled = true;
  let pending = 0;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;

  const stopEnabled = settings.watch('wap.push.enabled', true, (value) => {
    enabled = value !== false;
  });

  const cancelClose = () => {
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  };

  const scheduleClose = () => {
    if (closeTimer !== null) return;
    const check = () => {
      if (pending > 0) {
        closeTimer = setTimeout(check, 60);
        return;
      }
      closeTimer = null;
      window.close();
    };
    closeTimer = setTimeout(check, 60);
  };

  const finishOne = () => {
    pending = Math.max(0, pending - 1);
    if (document.hidden) scheduleClose();
  };

  const clearNotice = (timestamp: string) => {
    takeNotices<{ timestamp?: string }>((data, tag) => tag === String(timestamp) || data?.timestamp === String(timestamp));
  };

  const openStored = async (timestamp: string): Promise<void> => {
    cancelClose();
    await launchSelf();
    const message = await retrieveMessage(String(timestamp));
    if (message.type === 'text/vnd.wap.si') {
      display.showMessage(isExpired(message) ? null : message, isExpired(message));
      clearNotice(message.timestamp);
    } else if (message.type === 'text/vnd.wap.sl') {
      display.showMessage(message, false);
      clearNotice(message.timestamp);
    } else {
      display.showMessage(message, false);
    }
  };

  const postNotice = (message: StoredWapMessage) => {
    try {
      notice(
        messageTitle(message),
        {
          icon: ICON,
          body: notificationBody(message),
          tag: message.timestamp,
          data: { timestamp: message.timestamp },
        },
        () => void openStored(message.timestamp),
      );
    } catch {
      // Desktop browsers without notification permission still keep the stored message.
    }
  };

  const receive = async (raw: IncomingWapPush): Promise<void> => {
    pending++;
    try {
      const enabledNow = await settings.get('wap.push.enabled', enabled);
      enabled = enabledNow !== false;
      const parsed = parseMessage(raw, Date.now());
      const allowed =
        enabled &&
        parsed !== null &&
        (parsed.type === 'text/vnd.wap.connectivity-xml' || (isWhiteListed(parsed.sender) && !isExpired(parsed)));

      if (!allowed || !parsed) {
        finishOne();
        return;
      }

      const outcome = await putMessage(parsed);
      for (const gone of outcome.deleted) {
        clearNotice(gone.timestamp);
        display.closeIfShowing(gone.timestamp);
      }

      if (outcome.status === 'new') {
        if (outcome.message.action === 'signal-high' || outcome.message.action === 'execute-high') {
          pending = Math.max(0, pending - 1);
          await openStored(outcome.message.timestamp);
          return;
        }
        postNotice(outcome.message);
        finishOne();
      } else if (outcome.status === 'update') {
        display.updateIfShowing(outcome.message);
        postNotice(outcome.message);
        finishOne();
      } else {
        finishOne();
      }
    } catch (error) {
      finishOne();
      throw error;
    }
  };

  const onNotification = async (event: NotificationMessage): Promise<void> => {
    if (!event.clicked) return;
    const tag = event.tag ?? event.data?.timestamp;
    if (tag) await openStored(String(tag));
  };

  const discardAndClose = async (timestamp: string | null): Promise<void> => {
    if (timestamp) {
      clearNotice(timestamp);
      await deleteByTimestamp(timestamp).catch(() => undefined);
    }
    scheduleClose();
  };

  const visibilityChanged = () => {
    if (document.hidden) scheduleClose();
    else cancelClose();
  };
  document.addEventListener('visibilitychange', visibilityChanged);

  return {
    receive,
    openStored,
    onNotification,
    clearNotice,
    scheduleClose,
    discardAndClose,
    destroy() {
      stopEnabled();
      cancelClose();
      document.removeEventListener('visibilitychange', visibilityChanged);
    },
  };
}
