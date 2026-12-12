import type { Database } from '../db/client.ts';
import type { Transaction } from '../ingest/store.ts';
import { NO_SECRET_KEY } from '../team/git-host-kind.ts';
import { repositoryPathOf } from '../team/git-host-token.ts';
import {
  type SecretKey,
  decryptGithubAppSecret,
} from '../team/token-cipher.ts';
import { type GithubRequest, githubRequest } from './api.ts';
import {
  APP_CREDENTIALS_REFUSED,
  APP_KEY_UNREADABLE,
  type Conversion,
  GITHUB_UNREACHABLE,
  type Installation,
  byAccount,
  conversionOf,
  installationOf,
  isRecord,
  repositoryFailure,
  text,
  wholeNumber,
} from './answers.ts';
import { appJwt } from './jwt.ts';
import {
  type StoredApp,
  dropRepository,
  readApp,
  repositoryRow,
  writeRepository,
} from './store.ts';

export {
  APP_CANNOT_READ,
  APP_CREDENTIALS_REFUSED,
  APP_KEY_UNREADABLE,
  GITHUB_UNREACHABLE,
  type Installation,
} from './answers.ts';

export const LOOKUP_MAX_AGE_MS = 10 * 60 * 1000;
export const TOKEN_MARGIN_MS = 5 * 60 * 1000;
export const INSTALLATIONS_MAX_AGE_MS = 60 * 1000;
const PAGE_SIZE = 100;
const MAX_PAGES = 100;

type Reader = Database | Transaction;

export type Lookup =
  | { status: 'installed'; id: number }
  | { status: 'not-installed' }
  | { status: 'failed'; error: string };

export type AppAccessToken =
  | { status: 'ok'; token: string }
  | { status: 'not-installed' }
  | { status: 'failed'; error: string };

export type Installations =
  { ok: true; installations: Installation[] } | { ok: false; error: string };

export type ConversionResult =
  Conversion | { status: 'refused' } | { status: 'unreachable' };

export interface GithubAppTokens {
  lookup: (db: Reader, remote: string) => Promise<Lookup>;
  token: (db: Reader, remote: string) => Promise<AppAccessToken>;
  installations: (app: StoredApp) => Promise<Installations>;
  convert: (code: string) => Promise<ConversionResult>;
  forget: () => void;
  forgetInstallations: () => void;
}

export interface GithubAppOptions {
  secretKey: SecretKey;
  request?: GithubRequest;
  now?: () => Date;
}

interface State {
  secretKey: SecretKey;
  request: GithubRequest;
  now: () => Date;
  tokens: Map<string, { token: string; expiresAt: number }>;
  listed: { at: number; value: Installations } | undefined;
  generation: number;
}

type Signed = { ok: true; jwt: string } | { ok: false; error: string };

function jwtOf({ secretKey, now }: State, app: StoredApp): Signed {
  if (secretKey.status !== 'ok') return { ok: false, error: NO_SECRET_KEY };
  const pem = decryptGithubAppSecret(
    secretKey.key,
    'key',
    app.privateKeyCiphertext,
  );
  if (pem === undefined) return { ok: false, error: APP_KEY_UNREADABLE };
  try {
    return { ok: true, jwt: appJwt(app.appId, pem, now()) };
  } catch {
    return { ok: false, error: APP_KEY_UNREADABLE };
  }
}

function segments(remote: string): { owner: string; repo: string } {
  const [owner = '', repo = ''] = repositoryPathOf(remote).split('/');
  return { owner, repo };
}

async function lookUp(
  state: State,
  db: Reader,
  remote: string,
  app: StoredApp,
): Promise<Lookup> {
  const signed = jwtOf(state, app);
  if (!signed.ok) return { status: 'failed', error: signed.error };
  const { owner, repo } = segments(remote);
  const answer = await state.request(
    'GET',
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/installation`,
    { bearer: signed.jwt },
  );
  const id = isRecord(answer.body) ? wholeNumber(answer.body['id']) : undefined;
  const found = answer.status === 200 && id !== undefined;
  if (!found && answer.status !== 404) {
    return { status: 'failed', error: repositoryFailure(answer.status) };
  }
  await writeRepository(db, remote, {
    installationId: found ? id : null,
    at: state.now(),
    removals: app.removals,
  });
  return found ? { status: 'installed', id } : { status: 'not-installed' };
}

async function lookup(
  state: State,
  db: Reader,
  remote: string,
): Promise<Lookup> {
  const app = await readApp(db);
  if (app === undefined) return { status: 'not-installed' };
  const row = await repositoryRow(db, remote);
  const age =
    row === undefined
      ? Infinity
      : state.now().getTime() - row.checkedAt.getTime();
  if (row === undefined || age >= LOOKUP_MAX_AGE_MS) {
    return lookUp(state, db, remote, app);
  }
  return row.installationId === null
    ? { status: 'not-installed' }
    : { status: 'installed', id: row.installationId };
}

async function mint(
  state: State,
  remote: string,
  app: StoredApp,
  installation: number,
): Promise<AppAccessToken | 'gone'> {
  const signed = jwtOf(state, app);
  if (!signed.ok) return { status: 'failed', error: signed.error };
  const started = state.generation;
  const answer = await state.request(
    'POST',
    `/app/installations/${String(installation)}/access_tokens`,
    { bearer: signed.jwt, body: { repositories: [segments(remote).repo] } },
  );
  if (answer.status === 404) return 'gone';
  const body = isRecord(answer.body) ? answer.body : {};
  const token = text(body['token']);
  const expiresAt = Date.parse(text(body['expires_at']) ?? '');
  const created = answer.status === 201 || answer.status === 200;
  if (!created || token === undefined || !Number.isFinite(expiresAt)) {
    return { status: 'failed', error: repositoryFailure(answer.status) };
  }
  if (started === state.generation) {
    state.tokens.set(remote, { token, expiresAt });
  }
  return { status: 'ok', token };
}

async function token(
  state: State,
  db: Reader,
  remote: string,
): Promise<AppAccessToken> {
  const cached = state.tokens.get(remote);
  if (cached !== undefined) {
    if (cached.expiresAt - TOKEN_MARGIN_MS > state.now().getTime()) {
      return { status: 'ok', token: cached.token };
    }
    state.tokens.delete(remote);
  }
  const app = await readApp(db);
  if (app === undefined) return { status: 'not-installed' };
  const first = await lookup(state, db, remote);
  if (first.status !== 'installed') return first;
  const minted = await mint(state, remote, app, first.id);
  if (minted !== 'gone') return minted;
  await dropRepository(db, remote);
  const again = await lookUp(state, db, remote, app);
  if (again.status !== 'installed') return again;
  const retried = await mint(state, remote, app, again.id);
  if (retried !== 'gone') return retried;
  await dropRepository(db, remote);
  return { status: 'not-installed' };
}

async function readInstallations(
  state: State,
  app: StoredApp,
): Promise<Installations> {
  const signed = jwtOf(state, app);
  if (!signed.ok) return { ok: false, error: APP_KEY_UNREADABLE };
  const found: Installation[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const answer = await state.request(
      'GET',
      `/app/installations?per_page=${String(PAGE_SIZE)}&page=${String(page)}`,
      { bearer: signed.jwt },
    );
    if (answer.status === 401) {
      return { ok: false, error: APP_CREDENTIALS_REFUSED };
    }
    const entries = Array.isArray(answer.body) ? answer.body : undefined;
    const listed = entries?.map(installationOf);
    if (
      answer.status !== 200 ||
      listed === undefined ||
      listed.some((entry) => entry === undefined)
    ) {
      return { ok: false, error: GITHUB_UNREACHABLE };
    }
    found.push(...listed.filter((entry) => entry !== undefined));
    if (listed.length < PAGE_SIZE) break;
  }
  return { ok: true, installations: found.sort(byAccount) };
}

async function installations(
  state: State,
  app: StoredApp,
): Promise<Installations> {
  const at = state.now().getTime();
  if (
    state.listed !== undefined &&
    at - state.listed.at < INSTALLATIONS_MAX_AGE_MS
  ) {
    return state.listed.value;
  }
  const started = state.generation;
  const value = await readInstallations(state, app);
  if (started === state.generation) state.listed = { at, value };
  return value;
}

async function convert(
  { request }: State,
  code: string,
): Promise<ConversionResult> {
  const answer = await request(
    'POST',
    `/app-manifests/${encodeURIComponent(code)}/conversions`,
  );
  if (answer.status >= 400 && answer.status < 500) return { status: 'refused' };
  const converted =
    answer.status === 201 || answer.status === 200
      ? conversionOf(answer.body)
      : undefined;
  return converted ?? { status: 'unreachable' };
}

export function githubAppTokens({
  secretKey,
  request = githubRequest(),
  now = () => new Date(),
}: GithubAppOptions): GithubAppTokens {
  const state: State = {
    secretKey,
    request,
    now,
    tokens: new Map(),
    listed: undefined,
    generation: 0,
  };
  return {
    lookup: (db, remote) => lookup(state, db, remote),
    token: (db, remote) => token(state, db, remote),
    installations: (app) => installations(state, app),
    convert: (code) => convert(state, code),
    forget: () => {
      state.generation += 1;
      state.tokens.clear();
      state.listed = undefined;
    },
    forgetInstallations: () => {
      state.generation += 1;
      state.listed = undefined;
    },
  };
}
