import { unreachableHost } from '../team/token-check.ts';

export const APP_CREDENTIALS_REFUSED =
  "GitHub refused the app's credentials: connect it again";
export const APP_KEY_UNREADABLE =
  "The app's private key cannot be decrypted: connect it again";
export const APP_CANNOT_READ = 'GitHub App cannot read this repository';
export const GITHUB_UNREACHABLE = unreachableHost('github.com');

export interface Installation {
  id: number;
  account: string | null;
  accountType: string;
  repositorySelection: 'all' | 'selected';
  settingsUrl: string;
}

export interface Conversion {
  status: 'ok';
  appId: number;
  slug: string;
  name: string;
  ownerLogin: string;
  ownerType: string;
  htmlUrl: string;
  clientId: string;
  clientSecret: string;
  pem: string;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

export function wholeNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? value
    : undefined;
}

export function repositoryFailure(status: number): string {
  if (status === 401) return APP_CREDENTIALS_REFUSED;
  if (status === 403) return APP_CANNOT_READ;
  return GITHUB_UNREACHABLE;
}

type ConversionFields = Omit<Conversion, 'status' | 'appId'>;

function complete(
  fields: Record<keyof ConversionFields, string | undefined>,
): fields is ConversionFields {
  return Object.values(fields).every((value) => value !== undefined);
}

export function conversionOf(body: unknown): Conversion | undefined {
  if (!isRecord(body) || !isRecord(body['owner'])) return undefined;
  const appId = wholeNumber(body['id']);
  const fields = {
    slug: text(body['slug']),
    name: text(body['name']),
    ownerLogin: text(body['owner']['login']),
    ownerType: text(body['owner']['type']),
    htmlUrl: text(body['html_url']),
    clientId: text(body['client_id']),
    clientSecret: text(body['client_secret']),
    pem: text(body['pem']),
  };
  if (appId === undefined || !complete(fields)) return undefined;
  return { status: 'ok', appId, ...fields };
}

function accountNameOf(account: unknown): string | null | undefined {
  if (account === null) return null;
  if (!isRecord(account)) return undefined;
  return (
    text(account['login']) ?? text(account['slug']) ?? text(account['name'])
  );
}

function accountTypeOf(value: Record<string, unknown>): string | undefined {
  const account = value['account'];
  return (
    text(value['target_type']) ??
    (isRecord(account) ? text(account['type']) : undefined)
  );
}

export function installationOf(value: unknown): Installation | undefined {
  if (!isRecord(value)) return undefined;
  const id = wholeNumber(value['id']);
  const account = accountNameOf(value['account']);
  const accountType = accountTypeOf(value);
  const selection = value['repository_selection'];
  const settingsUrl = text(value['html_url']);
  if (
    id === undefined ||
    account === undefined ||
    accountType === undefined ||
    (selection !== 'all' && selection !== 'selected') ||
    settingsUrl === undefined
  ) {
    return undefined;
  }
  return {
    id,
    account,
    accountType,
    repositorySelection: selection,
    settingsUrl,
  };
}

export function byAccount(a: Installation, b: Installation): number {
  if (a.account === null || b.account === null) {
    if (a.account !== b.account) return a.account === null ? 1 : -1;
    return a.id - b.id;
  }
  const left = a.account.toLowerCase();
  const right = b.account.toLowerCase();
  if (left !== right) return left < right ? -1 : 1;
  return a.id - b.id;
}
