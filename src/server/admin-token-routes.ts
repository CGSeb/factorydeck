import { type Context, Hono } from 'hono';
import type { DefaultTokenStore } from '../team/default-git-host-token.ts';
import {
  type GitHostTokenStore,
  type SaveTokenResult,
  NO_SECRET_KEY,
  REMOTE_CHANGED,
  hostOf,
  repositoryPathOf,
  tokenFields,
} from '../team/git-host-token.ts';
import type { RunHostCli } from '../team/host-cli.ts';
import { checkToken, isRecord } from '../team/token-check.ts';
import { type SecretKey, encryptToken } from '../team/token-cipher.ts';
import type { WriteAccess } from '../team/write-access.ts';
import { defaultTokenRoutes } from './admin-default-token-routes.ts';
import {
  type GithubAppSource,
  githubAppRoutes,
} from './admin-github-app-routes.ts';
import type { ApiContext, Unreachable } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { pathId } from './path-id.ts';

export interface GitHostTokenSource {
  secretKey: SecretKey;
  store: GitHostTokenStore;
  run: RunHostCli;
  defaults?: DefaultTokenStore | undefined;
}

const NOT_FOUND = { error: 'Not found' };

async function jsonObject(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => undefined);
  return isRecord(body) ? body : {};
}

function savedAnswer(
  c: Context<AuthEnv>,
  result: SaveTokenResult | Unreachable,
  check: { defaultBranch: string; writeAccess: WriteAccess },
): Response {
  if (result.status === 'unreachable') return c.json(result, 503);
  if (result.status === 'missing') return c.json(NOT_FOUND, 404);
  if (result.status === 'remote-changed') {
    return c.json({ error: REMOTE_CHANGED }, 409);
  }
  const { defaultBranch, writeAccess } = check;
  return c.json({ ...result.token, defaultBranch, writeAccess }, 200);
}

function gitHostTokenRoutes(
  { secretKey, store, run }: GitHostTokenSource,
  { fromDatabase }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.put('/:id/git-host', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const target = await fromDatabase(() => store.project(id));
    if (target === undefined) return c.json(NOT_FOUND, 404);
    if ('status' in target) return c.json(target, 503);
    const fields = tokenFields(await jsonObject(c), target.remote);
    if (!fields.ok) {
      return c.json({ error: fields.error, field: fields.field }, 400);
    }
    if (secretKey.status !== 'ok') return c.json({ error: NO_SECRET_KEY }, 503);
    const check = await checkToken(
      run,
      {
        gitHost: fields.gitHost,
        host: hostOf(target.remote),
        path: repositoryPathOf(target.remote),
      },
      fields.token,
    );
    if (check.status === 'cli-missing') {
      return c.json({ error: check.error }, 503);
    }
    if (check.status === 'refused') {
      return c.json({ error: check.error, field: 'token' }, 422);
    }
    const ciphertext = encryptToken(secretKey.key, id, fields.token);
    const result = await fromDatabase(() =>
      store.save(id, {
        remote: target.remote,
        storedGitHost: fields.storedGitHost,
        ciphertext,
        by: c.get('account').id,
      }),
    );
    return savedAnswer(c, result, check);
  });
  routes.delete('/:id/git-host/token', async (c) => {
    const id = pathId(c.req.param('id'));
    if (id === undefined) return c.json(NOT_FOUND, 404);
    const forgotten = await fromDatabase(() => store.forget(id));
    if (forgotten === false) return c.json(NOT_FOUND, 404);
    if (forgotten !== true) return c.json(forgotten, 503);
    return c.body(null, 204);
  });
  return routes;
}

function mountGitHostTokens(
  routes: Hono<AuthEnv>,
  source: GitHostTokenSource,
  context: ApiContext,
): void {
  routes.route('/projects', gitHostTokenRoutes(source, context));
  const { secretKey, run, defaults } = source;
  if (defaults === undefined) return;
  routes.route(
    '/git-host-tokens',
    defaultTokenRoutes({ secretKey, run, store: defaults }, context),
  );
}

export function mountTokenRoutes(
  routes: Hono<AuthEnv>,
  admin:
    | {
        gitHostTokens?: GitHostTokenSource | undefined;
        githubApp?: GithubAppSource | undefined;
      }
    | undefined,
  context: ApiContext,
): void {
  if (admin?.gitHostTokens !== undefined) {
    mountGitHostTokens(routes, admin.gitHostTokens, context);
  }
  if (admin?.githubApp !== undefined) {
    routes.route('/github-app', githubAppRoutes(admin.githubApp, context));
  }
}
