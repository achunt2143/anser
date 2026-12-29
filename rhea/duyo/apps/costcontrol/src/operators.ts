/** Operator balance and top-up configurations by MCC_MNC, carried over from Gaia's Usage configs. */

export interface OperatorConfig {
  provider: string;
  isFree: boolean;
  isRoamingFree: boolean;
  currency: string;
  defaultLowLimit: number;
  balance?: {
    destination: string;
    text: () => string;
    senders: string[];
    regexp: string;
    zeroRegexp?: string;
    minimumDelay: number;
  };
  topup?: {
    destination?: string;
    ussdDestination?: string;
    text?: string;
    senders?: string[];
    confirmationRegexp?: string;
    incorrectCodeRegexp?: string;
  };
}

const THREE_HOURS = 3 * 60 * 60 * 1000;

function vivoCheckBalanceText(now = new Date()): string {
  const pad = (value: number, width: number) => String(value).padStart(width, '0');
  const date = `${pad(now.getUTCFullYear(), 4)}${pad(now.getUTCMonth() + 1, 2)}${pad(now.getUTCDate(), 2)}`;
  const time = `${pad(now.getUTCHours(), 2)}${pad(now.getUTCMinutes(), 2)}${pad(now.getUTCSeconds(), 2)}`;
  return `${'0'.repeat(32)}OWD${date}${time}011100102`;
}

const VIVO: OperatorConfig = {
  provider: 'Vivo',
  isFree: true,
  isRoamingFree: true,
  currency: 'R$',
  defaultLowLimit: 3,
  balance: {
    destination: '4850',
    text: () => vivoCheckBalanceText(),
    senders: ['4850'],
    regexp: '^[0-9]{14}011100102([0-9]+)\\.([0-9]{1,2})',
    minimumDelay: THREE_HOURS,
  },
  topup: {
    destination: '7000',
    ussdDestination: '*321#',
    text: '&code',
    senders: ['1515', '7000'],
    confirmationRegexp: 'Voce recarregou R\\$\\s*([0-9]+)(?:[,\\.]([0-9]+))?',
    incorrectCodeRegexp: '(Favor enviar|envie novamente|Verifique) o codigo de recarga',
  },
};

const MOVISTAR_COLOMBIA: OperatorConfig = {
  provider: 'Movistar',
  isFree: true,
  isRoamingFree: true,
  currency: '$',
  defaultLowLimit: 2000,
  balance: {
    destination: '611',
    text: () => 'SALDO,A',
    senders: ['612', '611'],
    regexp: 'Saldo total:\\$([0-9,]+)\\.([0-9]{2})',
    minimumDelay: THREE_HOURS,
  },
  topup: {
    ussdDestination: '*611#',
  },
};

const MOVISTAR_URUGUAY: OperatorConfig = {
  provider: 'Movistar',
  isFree: true,
  isRoamingFree: true,
  currency: '$',
  defaultLowLimit: 0,
  balance: {
    destination: '222',
    text: () => 'SALDO',
    senders: ['222'],
    regexp: 'Recarga \\$([0-9,]+)(?:\\.([0-9]+))?',
    zeroRegexp: '(Su saldo actual es cero)',
    minimumDelay: THREE_HOURS,
  },
  topup: {
    ussdDestination: '*222*1*1#',
  },
};

const MOVISTAR_PERU: OperatorConfig = {
  provider: 'Movistar',
  isFree: true,
  isRoamingFree: false,
  currency: 'S/.',
  defaultLowLimit: 1,
  balance: {
    destination: '600',
    text: () => 'S',
    senders: ['515'],
    regexp: '([0-9,]+)\\.([0-9]{2})',
    zeroRegexp: '(Usted no tiene saldo en sus cuentas)',
    minimumDelay: THREE_HOURS,
  },
};

const OPERATORS: Record<string, OperatorConfig> = {
  '724_6': VIVO,
  '724_06': VIVO,
  '724_10': VIVO,
  '724_11': VIVO,
  '724_23': VIVO,
  '732_123': MOVISTAR_COLOMBIA,
  '748_7': MOVISTAR_URUGUAY,
  '748_07': MOVISTAR_URUGUAY,
  '716_6': MOVISTAR_PERU,
  '716_06': MOVISTAR_PERU,
};

export function operatorFor(mcc?: string | null, mnc?: string | null): OperatorConfig | null {
  if (!mcc || !mnc) return null;
  return OPERATORS[`${mcc}_${mnc}`] ?? null;
}
