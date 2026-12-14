import {
  OFFLINE,
  defaultFetch,
  failed,
  type Reply,
  send,
  unreachableOf,
} from './api-client.ts';

export const CODE_INVALID = 'This code is not valid or has expired.';

export interface CliLogin {
  machine: string;
  userCode: string;
  account: { name: string; email: string };
}

export type CliLoginRead =
  | { status: 'ok'; login: CliLogin }
  | { status: 'invalid' }
  | { status: 'failed'; message: string };

export type ReadCliLogin = (code: string) => Promise<CliLoginRead>;

export type CliDecision = 'approve' | 'cancel';

export type CliDecisionOutcome =
  | { status: 'done' }
  | { status: 'invalid' }
  | { status: 'failed'; message: string };

export type DecideCliLogin = (
  code: string,
  decision: CliDecision,
) => Promise<CliDecisionOutcome>;

function text(body: object, key: string): string | undefined {
  const value: unknown = Object.entries(body).find(
    ([name]) => name === key,
  )?.[1];
  return typeof value === 'string' ? value : undefined;
}

export function cliLoginOf(body: unknown): CliLogin | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const account: unknown = 'account' in body ? body.account : undefined;
  if (typeof account !== 'object' || account === null) return undefined;
  const machine = text(body, 'machine');
  const userCode = text(body, 'userCode');
  const name = text(account, 'name');
  const email = text(account, 'email');
  if (
    machine === undefined ||
    userCode === undefined ||
    name === undefined ||
    email === undefined
  ) {
    return undefined;
  }
  return { machine, userCode, account: { name, email } };
}

function post(
  fetchImpl: typeof fetch,
  path: string,
  code: string,
): Promise<Reply | typeof OFFLINE> {
  return send(fetchImpl, path, { method: 'POST', json: { code } });
}

export function cliLoginReader(
  fetchImpl: typeof fetch = defaultFetch,
): ReadCliLogin {
  return async (code) => {
    const reply = await post(fetchImpl, '/api/auth/cli', code);
    if (reply === OFFLINE) return failed();
    if (reply.status === 410 || reply.status === 400) {
      return { status: 'invalid' };
    }
    if (reply.status !== 200) return failed(unreachableOf(reply.status));
    const login = cliLoginOf(reply.body);
    return login === undefined ? failed() : { status: 'ok', login };
  };
}

export function cliLoginDecider(
  fetchImpl: typeof fetch = defaultFetch,
): DecideCliLogin {
  return async (code, decision) => {
    const reply = await post(fetchImpl, `/api/auth/cli/${decision}`, code);
    if (reply === OFFLINE) return failed();
    if (reply.status === 204) return { status: 'done' };
    if (reply.status === 410 || reply.status === 400) {
      return { status: 'invalid' };
    }
    return failed(unreachableOf(reply.status));
  };
}
