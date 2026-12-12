import { type Context, Hono } from 'hono';
import type { Database } from '../db/client.ts';
import {
  appName,
  hostnameOf,
  manifestAction,
  manifestOf,
  ownerField,
  randomSuffix,
} from '../github-app/manifest.ts';
import type { Account } from '../auth/types.ts';
import type { Conversion } from '../github-app/answers.ts';
import type { GithubAppTokens, Installation } from '../github-app/service.ts';
import type { ManifestStates } from '../github-app/states.ts';
import {
  type NewApp,
  type StoredApp,
  readApp,
  removeApp,
  saveApp,
} from '../github-app/store.ts';
import { NO_SECRET_KEY } from '../team/git-host-kind.ts';
import { isRecord } from '../team/token-check.ts';
import {
  type SecretKey,
  encryptGithubAppSecret,
} from '../team/token-cipher.ts';
import type { ApiContext } from './api-context.ts';
import { type AuthEnv, type AuthSource, sessionToken } from './auth-routes.ts';
import { originOf } from './origin.ts';

export const APP_EXISTS = 'A GitHub App is already connected';

export interface GithubAppStore {
  read: () => Promise<StoredApp | undefined>;
  save: (app: NewApp, by: number) => Promise<'created' | 'exists'>;
  remove: () => Promise<void>;
}

export interface GithubAppSource {
  secretKey: SecretKey;
  tokens: GithubAppTokens;
  states: ManifestStates;
  store: GithubAppStore;
}

export interface GithubAppView {
  appId: number;
  slug: string;
  name: string;
  owner: { login: string; type: string };
  htmlUrl: string;
  installUrl: string;
  createdAt: string;
  createdBy: { name: string } | null;
  installations: Installation[] | null;
  installationsError: string | null;
}

export type GithubAppResponse =
  | {
      status: 'ok';
      refreshSeconds: number;
      secretKey: boolean;
      app: GithubAppView | null;
    }
  | { status: 'unreachable'; refreshSeconds: number };

export type CallbackResult =
  | 'expired'
  | 'database'
  | 'no-secret-key'
  | 'exists'
  | 'refused'
  | 'unreachable'
  | 'created';

export function githubAppStore(
  db: Database,
  now: () => Date = () => new Date(),
): GithubAppStore {
  return {
    read: () => readApp(db),
    save: (app, by) => saveApp(db, app, by, now()),
    remove: () => removeApp(db),
  };
}

async function jsonObject(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => undefined);
  return isRecord(body) ? body : {};
}

async function viewOf(
  tokens: GithubAppTokens,
  app: StoredApp,
): Promise<GithubAppView> {
  const listed = await tokens.installations(app);
  return {
    appId: app.appId,
    slug: app.slug,
    name: app.name,
    owner: { login: app.ownerLogin, type: app.ownerType },
    htmlUrl: app.htmlUrl,
    installUrl: `https://github.com/apps/${app.slug}/installations/new`,
    createdAt: app.createdAt.toISOString(),
    createdBy: app.createdBy,
    installations: listed.ok ? listed.installations : null,
    installationsError: listed.ok ? null : listed.error,
  };
}

export function githubAppRoutes(
  { secretKey, tokens, states, store }: GithubAppSource,
  { refreshSeconds, fromDatabase, publicUrl }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.get('/', async (c) => {
    const body: GithubAppResponse = await fromDatabase(async () => {
      const app = await store.read();
      return {
        status: 'ok',
        refreshSeconds,
        secretKey: secretKey.status === 'ok',
        app: app === undefined ? null : await viewOf(tokens, app),
      };
    });
    return c.json(body, body.status === 'ok' ? 200 : 503);
  });
  routes.post('/manifest', async (c) => {
    const reachable = await fromDatabase(() => Promise.resolve(true));
    if (reachable !== true) return c.json(reachable, 503);
    const field = ownerField(await jsonObject(c));
    if (!field.ok) return c.json({ error: field.error, field: 'owner' }, 400);
    if (secretKey.status !== 'ok') return c.json({ error: NO_SECRET_KEY }, 503);
    const stored = await fromDatabase(() => store.read());
    if (stored !== undefined && 'status' in stored) {
      return c.json(stored, 503);
    }
    if (stored !== undefined) return c.json({ error: APP_EXISTS }, 409);
    const origin = originOf(c, publicUrl);
    const state = states.create(c.get('account').id);
    const manifest = manifestOf(
      origin,
      appName(hostnameOf(origin), randomSuffix()),
    );
    return c.json(
      {
        action: manifestAction(field.owner, state),
        manifest: JSON.stringify(manifest),
      },
      200,
    );
  });
  routes.delete('/', async (c) => {
    const removed = await fromDatabase(() => store.remove());
    if (removed !== undefined) return c.json(removed, 503);
    tokens.forget();
    return c.body(null, 204);
  });
  return routes;
}

export function callbackLocation(result: CallbackResult): string {
  return `/projects?githubApp=${result}#github-app`;
}

type DatabaseContext = Pick<ApiContext, 'fromDatabase'>;

async function managerOfState(
  c: Context,
  states: ManifestStates,
  auth: Pick<AuthSource, 'authenticate'>,
  { fromDatabase }: DatabaseContext,
): Promise<Account | 'expired' | 'database'> {
  const pending = states.take(c.req.query('state'));
  const cookie = sessionToken(c);
  if (pending === undefined || cookie === undefined) return 'expired';
  const signedIn = await fromDatabase(async () => ({
    account: await auth.authenticate(cookie),
  }));
  if ('status' in signedIn) return 'database';
  const { account } = signedIn;
  return account?.role === 'manager' && account.id === pending.accountId
    ? account
    : 'expired';
}

async function saveConverted(
  { tokens, store }: GithubAppSource,
  { status: _status, pem, clientSecret, ...app }: Conversion,
  { key, by }: { key: Buffer; by: number },
  { fromDatabase }: DatabaseContext,
): Promise<CallbackResult> {
  const saved = await fromDatabase(() =>
    store.save(
      {
        ...app,
        privateKeyCiphertext: encryptGithubAppSecret(key, 'key', pem),
        clientSecretCiphertext: encryptGithubAppSecret(
          key,
          'secret',
          clientSecret,
        ),
      },
      by,
    ),
  );
  if (typeof saved !== 'string') return 'database';
  if (saved === 'created') tokens.forgetInstallations();
  return saved;
}

async function callbackResult(
  c: Context,
  source: GithubAppSource,
  auth: Pick<AuthSource, 'authenticate'>,
  context: DatabaseContext,
): Promise<CallbackResult> {
  const { secretKey, tokens, states, store } = source;
  const account = await managerOfState(c, states, auth, context);
  if (typeof account === 'string') return account;
  if (secretKey.status !== 'ok') return 'no-secret-key';
  const stored = await context.fromDatabase(() => store.read());
  if (stored !== undefined && 'status' in stored) return 'database';
  if (stored !== undefined) return 'exists';
  const code = c.req.query('code')?.trim() ?? '';
  if (code === '') return 'refused';
  const converted = await tokens.convert(code);
  if (converted.status !== 'ok') return converted.status;
  const owner = { key: secretKey.key, by: account.id };
  return saveConverted(source, converted, owner, context);
}

export function githubAppCallback(
  source: GithubAppSource,
  auth: Pick<AuthSource, 'authenticate'>,
  context: Pick<ApiContext, 'fromDatabase'>,
) {
  return async (c: Context): Promise<Response> =>
    c.redirect(
      callbackLocation(await callbackResult(c, source, auth, context)),
      303,
    );
}
