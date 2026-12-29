import { onMessage } from '#kit';

import { handleAlarm, handleCallEnded, handleNetworkAlarm, handleSmsReceived, handleSmsSent } from './service.js';

let pending = 0;
let closing: ReturnType<typeof setTimeout> | null = null;

function run(task: Promise<unknown>): void {
  pending++;
  if (closing !== null) {
    clearTimeout(closing);
    closing = null;
  }
  void task.finally(() => {
    pending = Math.max(0, pending - 1);
    if (pending === 0 && window.parent === window) {
      closing = setTimeout(() => {
        if (pending === 0) window.close();
      }, 60);
    }
  });
}

onMessage<{ id?: number; sender: string; body: string }>('sms-received', (sms) => run(handleSmsReceived(sms)));
onMessage<{ receiver?: string; body: string }>('sms-sent', (sms) => run(handleSmsSent(sms)));
onMessage<{ direction?: string; duration?: number }>('telephony-call-ended', (call) => run(handleCallEnded(call)));
onMessage<{ data?: { type?: string } }>('alarm', (alarm) => run(handleAlarm(alarm)));
onMessage('networkstats-alarm', () => run(handleNetworkAlarm()));
