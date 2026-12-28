import { settings } from '#kit/phone.js';

/** Alerts from the mobile network (CMAS). The numbers are those of the standards. */
export interface Broadcast {
  /** Of GSM; `cdmaServiceCategory` is `null` then. */
  messageId: number;
  cdmaServiceCategory: number | null;
  serviceId: number;
  body: string;
}

export interface Noted {
  clicked: boolean;
  body: string;
  data: { title: string };
}

export interface Alert {
  title: string;
  body: string;
  /** It is in the tray already, and has been heard. */
  known?: boolean;
}

export const TITLE = 'Emergency Alert';

export const isAlert = ({ messageId, cdmaServiceCategory: category }: Broadcast): boolean =>
  category === null ? messageId >= 4370 && messageId < 4400 : category >= 0x1000 && category <= 0x10ff;

/** Those of the president cannot be turned off. */
export const isPresidential = ({ messageId, cdmaServiceCategory: category }: Broadcast): boolean =>
  category === null ? messageId === 4370 || messageId === 4383 : category === 0x1000;

const show = (alert: Alert) => window.open(`/attention.html#${encodeURIComponent(JSON.stringify(alert))}`, '_blank', 'attention');

export async function heard(message: Broadcast): Promise<void> {
  const wanted = isAlert(message) && (isPresidential(message) || !!(await settings.get<boolean[]>('cmas.enabled', []))[message.serviceId]);
  if (wanted) show({ title: TITLE, body: message.body });
  else window.close();
}

export function showAgain({ clicked, body, data }: Noted): void {
  if (clicked) show({ title: data.title, body, known: true });
  else window.close();
}
