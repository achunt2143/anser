/** What the network answered to a code such as `*#21#`, in words. */
export interface Answer {
  success: boolean;
  serviceCode?: string;
  statusMessage?: string | null;
  additionalInformation?: unknown;
}

const TITLES: Record<string, string> = {
  scCallBarring: 'Call barring', scCallForwarding: 'Call forwarding', scClip: 'Incoming Caller ID', scClir: 'Outgoing Caller ID', scPwd: 'Password change', scCallWaiting: 'Call waiting',
  scPin: 'PIN change', scPin2: 'PIN2 change', scPuk: 'Unblock PIN', scPuk2: 'Unblock PIN2', scImei: 'IMEI',
};

const TEXTS: Record<string, string> = {
  smServiceEnabled: 'Service was enabled', smServiceDisabled: 'Service has been disabled', smServiceRegistered: 'Registration was successful', smServiceErased: 'Erasure was successful',
  smServiceInterrogated: 'Request was successful', smServiceNotProvisioned: 'Service not provisioned', smPinChanged: 'PIN successfully changed', smPinUnblocked: 'PIN successfully unblocked',
  emMmiError: 'Connection problem or invalid MMI code', emMmiErrorPasswordIncorrect: 'Incorrect Password', emMmiErrorMismatchPin: 'The PINs you typed do not match',
  GenericFailure: 'The network did not accept this code.', RequestNotSupported: 'Request not supported', RadioNotAvailable: 'Radio not available',
};

export function inWords(answer: Answer, operator = ''): { title: string; content: string } {
  const { success, serviceCode = '', statusMessage, additionalInformation: left } = answer;
  const title = TITLES[serviceCode] ?? (operator ? `${operator} services` : 'Network services');
  const said = statusMessage ? (TEXTS[statusMessage] ?? statusMessage) : success ? 'Message successfully sent' : TEXTS['emMmiError']!;
  const tries = !success && typeof left === 'number' ? ` ${left === 1 ? 'Only 1 retry left' : `${left} retries left`}` : '';
  return { title, content: said + tries };
}
