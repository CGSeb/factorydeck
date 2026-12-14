import { Hono } from 'hono';
import {
  type DefaultToken,
  type DefaultTokenStore,
  checkAccountToken,
  defaultTokenHost,
} from '../team/default-git-host-token.ts';
import { NO_SECRET_KEY, tokenField } from '../team/git-host-token.ts';
import type { RunHostCli } from '../team/host-cli.ts';
import { type SecretKey, encryptSecret } from '../team/token-cipher.ts';
import type { ApiContext } from './api-context.ts';
import type { AuthEnv } from './auth-routes.ts';
import { NOT_FOUND, jsonObject, okOr503 } from './route-helpers.ts';

export interface DefaultTokenSource {
  secretKey: SecretKey;
  store: DefaultTokenStore;
  run: RunHostCli;
}

export type DefaultTokensResponse =
  | {
      status: 'ok';
      refreshSeconds: number;
      secretKey: boolean;
      tokens: DefaultToken[];
    }
  | { status: 'unreachable'; refreshSeconds: number };

export function defaultTokenRoutes(
  { secretKey, store, run }: DefaultTokenSource,
  { refreshSeconds, fromDatabase }: ApiContext,
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  routes.get('/', async (c) => {
    const body: DefaultTokensResponse = await fromDatabase(async () => ({
      status: 'ok',
      refreshSeconds,
      secretKey: secretKey.status === 'ok',
      tokens: await store.list(),
    }));
    return okOr503(c, body);
  });
  routes.put('/:host', async (c) => {
    const host = defaultTokenHost(c.req.param('host'));
    if (host === undefined) return c.json(NOT_FOUND, 404);
    const reachable = await fromDatabase(() => Promise.resolve(true));
    if (reachable !== true) return c.json(reachable, 503);
    const field = tokenField(await jsonObject(c));
    if (!field.ok) {
      return c.json({ error: field.error, field: field.field }, 400);
    }
    if (secretKey.status !== 'ok') return c.json({ error: NO_SECRET_KEY }, 503);
    const check = await checkAccountToken(run, host, field.token);
    if (check.status === 'cli-missing') {
      return c.json({ error: check.error }, 503);
    }
    if (check.status === 'refused') {
      return c.json({ error: check.error, field: 'token' }, 422);
    }
    const ciphertext = encryptSecret(
      secretKey.key,
      { kind: 'default', host: host },
      field.token,
    );
    const saved = await fromDatabase(() =>
      store.save(host, ciphertext, c.get('account').id),
    );
    if ('status' in saved) return c.json(saved, 503);
    return c.json({ ...saved, writeAccess: check.writeAccess }, 200);
  });
  routes.delete('/:host', async (c) => {
    const host = defaultTokenHost(c.req.param('host'));
    if (host === undefined) return c.json(NOT_FOUND, 404);
    const forgotten = await fromDatabase(() => store.forget(host));
    if (forgotten !== undefined) return c.json(forgotten, 503);
    return c.body(null, 204);
  });
  return routes;
}
