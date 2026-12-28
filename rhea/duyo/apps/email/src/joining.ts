import type { Account, Config } from './engine.js';
import { api, appear } from './mail.js';
import { googleConfig, isGoogle, isMicrosoft } from './model.js';

/** Making an account: finding out how to reach the server, and trying it. */

export interface Who {
  name: string;
  address: string;
  password: string;
  /** Only where the server for sending wants another one. */
  outgoing?: string;
}

export class Trouble extends Error {
  constructor(
    readonly error: string,
    readonly server?: string,
  ) {
    super(error);
  }
}

const learn = (emailAddress: string): Promise<{ result: string; configInfo: Config | null }> => new Promise((done) => api.learnAboutAccount({ emailAddress }, done));

/** Throws a `Trouble` that says why not. */
export async function join({ name, address, password, outgoing }: Who, config: Config | null = null): Promise<Account> {
  if (!navigator.onLine) throw new Trouble('offline');
  let how = config;
  if (!how) {
    if (isMicrosoft(address)) throw new Trouble('microsoft');
    if (isGoogle(address)) how = googleConfig(address);
    else {
      const { result, configInfo } = await learn(address);
      // Mail of a company that Google keeps for it.
      how = result === 'need-oauth2' ? googleConfig(address) : configInfo;
    }
    if (!how) throw new Trouble('no-config-info');
  }
  return new Promise((done, failed) =>
    api.tryToCreateAccount({ displayName: name, emailAddress: address, password, outgoingPassword: outgoing ?? password }, how, (error, details, account) => {
      if (error || !account) failed(new Trouble(error ?? 'unknown', details?.server));
      else void appear(account.id).then(done);
    }),
  );
}
