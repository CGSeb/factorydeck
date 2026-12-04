import { type Context, Hono, type MiddlewareHandler } from 'hono';
import { PARSER_VERSION } from '../cli-ingest/batch.ts';
import type { CliConnections } from '../cli-login/connections.ts';
import {
  LOGIN_LIFETIME_MS,
  POLL_INTERVAL_MS,
  type PendingLogins,
  formatUserCode,
} from '../cli-login/pending.ts';
import type { RunnerRuns } from '../runners/protocol.ts';
import {
  RUNNER_HEADER,
  RUNNER_TOKEN_PREFIX,
  runnerNameOf,
} from '../runners/runner-name.ts';
import type { RunnerOwner } from '../runners/runner-owner.ts';
import type { RunnerTokens } from '../runners/runner-tokens.ts';
import type { RecordHeartbeat } from '../runners/store.ts';
import type { ApiContext } from './api-context.ts';
import { type CliCaller, meOf } from './cli-caller.ts';
import { RUN_LOGIN, jsonObject } from './cli-body.ts';
import { overHttps } from './auth-routes.ts';
import {
  type ReadOffsets,
  type StoreBatch,
  ingestRoute,
  offsetsRoute,
} from './ingest-routes.ts';
import { runnerRoutes } from './runner-routes.ts';
import { runnerRunRoutes } from './runner-run-routes.ts';

export interface CliSource {
  logins: PendingLogins;
  connections: CliConnections;
  ingest?: StoreBatch | undefined;
  offsets?: ReadOffsets | undefined;
  runners?: RecordHeartbeat | undefined;
  runnerRuns?: RunnerRuns | undefined;
  runnerTokens?: Pick<RunnerTokens, 'authenticate'> | undefined;
}

export interface CliEnv {
  Variables: { cli: CliCaller; owner: RunnerOwner };
}

export { RUN_LOGIN };
export const CLI_PATH_PREFIX = '/api/cli/';
export const LOGIN_GONE =
  'This login is no longer valid. Run factorydeck login again.';
export const TOO_MANY_LOGINS = 'Too many pending logins, try again later';
const MAX_MACHINE = 80;
const BEARER = /^Bearer\s+(?<token>\S+)\s*$/i;
const OPEN_CLI_ROUTES = new Set([
  'POST /api/cli/login',
  'POST /api/cli/login/poll',
]);
const RUNNER_TOKEN_ROUTES = new Set([
  'GET /api/cli/me',
  'GET /api/cli/version',
  'POST /api/cli/ingest',
  'POST /api/cli/ingest/offsets',
]);
const RUNNER_PATH_PREFIX = '/api/cli/runner/';
export const RUNNER_TOKENS_ONLY_RUN = 'Runner tokens only run runners';
export const RUNNER_NAME_REQUIRED = 'Runner name is required';

function machineError(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') {
    return 'Machine is required';
  }
  if (Array.from(value.trim()).length > MAX_MACHINE) {
    return `Machine must be at most ${MAX_MACHINE} characters`;
  }
  if (value.includes('\0')) return 'Machine holds a NUL character';
  return undefined;
}

function originOf(c: Context, publicUrl: string | undefined): string {
  if (publicUrl !== undefined) return publicUrl;
  const url = new URL(c.req.url);
  const host = c.req.header('host') ?? url.host;
  return `${overHttps(c) ? 'https' : 'http'}://${host}`;
}

export function bearerToken(c: Context): string | undefined {
  return BEARER.exec(c.req.header('authorization') ?? '')?.groups?.['token'];
}

function runnerTokenAllows(c: Context): boolean {
  const method = c.req.method === 'HEAD' ? 'GET' : c.req.method;
  return (
    RUNNER_TOKEN_ROUTES.has(`${method} ${c.req.path}`) ||
    c.req.path.startsWith(RUNNER_PATH_PREFIX)
  );
}

async function callerOf(
  c: Context,
  { connections, runnerTokens }: CliSource,
): Promise<CliCaller | undefined> {
  const token = bearerToken(c);
  if (token?.startsWith(RUNNER_TOKEN_PREFIX) === true) {
    const signedIn = await runnerTokens?.authenticate(token);
    if (signedIn === undefined) return undefined;
    const runnerName = runnerNameOf(c.req.header(RUNNER_HEADER));
    return { kind: 'runner-token', runnerName, ...signedIn };
  }
  const signedIn = await connections.authenticate(token);
  return signedIn === undefined
    ? undefined
    : { kind: 'connection', ...signedIn };
}

function bearerGuard(
  source: CliSource,
  { fromDatabase }: ApiContext,
): MiddlewareHandler<CliEnv> {
  return async (c, next) => {
    if (OPEN_CLI_ROUTES.has(`${c.req.method} ${c.req.path}`)) return next();
    const signedIn = await fromDatabase(async () => ({
      cli: await callerOf(c, source),
    }));
    if ('status' in signedIn) return c.json(signedIn, 503);
    const { cli } = signedIn;
    if (cli === undefined) return c.json({ error: RUN_LOGIN }, 401);
    if (cli.kind === 'runner-token' && !runnerTokenAllows(c)) {
      return c.json({ error: RUNNER_TOKENS_ONLY_RUN }, 403);
    }
    if (
      cli.kind === 'runner-token' &&
      cli.runnerName === undefined &&
      c.req.header(RUNNER_HEADER) !== undefined
    ) {
      return c.json({ error: RUNNER_NAME_REQUIRED, field: RUNNER_HEADER }, 400);
    }
    c.set('cli', cli);
    return next();
  };
}

function runnerOwnerGuard(): MiddlewareHandler<CliEnv> {
  return async (c, next) => {
    const cli = c.get('cli');
    if (cli.kind === 'connection') {
      c.set('owner', { connectionId: cli.connectionId });
      return next();
    }
    if (cli.runnerName === undefined) {
      return c.json({ error: RUNNER_NAME_REQUIRED, field: RUNNER_HEADER }, 400);
    }
    c.set('owner', { tokenId: cli.tokenId, name: cli.runnerName });
    return next();
  };
}

function loginRoutes(
  routes: Hono<CliEnv>,
  { logins, connections }: CliSource,
  { fromDatabase, publicUrl }: ApiContext,
): void {
  routes.post('/login', async (c) => {
    const { machine } = await jsonObject(c);
    const error = machineError(machine);
    if (error !== undefined) return c.json({ error, field: 'machine' }, 400);
    const started = logins.start(String(machine).trim());
    if (started.status === 'full') {
      return c.json({ error: TOO_MANY_LOGINS }, 503);
    }
    const userCode = formatUserCode(started.userCode);
    return c.json({
      deviceCode: started.deviceCode,
      userCode,
      verificationUrl: `${originOf(c, publicUrl)}/cli?code=${userCode}`,
      expiresIn: LOGIN_LIFETIME_MS / 1000,
      interval: POLL_INTERVAL_MS / 1000,
    });
  });
  routes.post('/login/poll', async (c) => {
    const { deviceCode } = await jsonObject(c);
    if (typeof deviceCode !== 'string' || deviceCode === '') {
      return c.json(
        { error: 'Device code is required', field: 'deviceCode' },
        400,
      );
    }
    const polled = logins.poll(deviceCode);
    switch (polled.status) {
      case 'slow-down':
        return c.json({ error: 'Slow down' }, 429);
      case 'gone':
        return c.json({ error: LOGIN_GONE }, 410);
      case 'pending':
        return c.json({ status: 'pending' }, 202);
      case 'approved':
        break;
    }
    const connected = await fromDatabase(() =>
      connections.connect(polled.accountId, polled.machine),
    ).catch((error: unknown) => {
      polled.undo();
      throw error;
    });
    if (connected !== undefined && 'status' in connected) {
      polled.undo();
      return c.json(connected, 503);
    }
    polled.done();
    if (connected === undefined) return c.json({ error: LOGIN_GONE }, 410);
    return c.json(connected, 200);
  });
}

export function cliRoutes(
  source: CliSource,
  context: ApiContext,
): Hono<CliEnv> {
  const routes = new Hono<CliEnv>();
  routes.use('*', bearerGuard(source, context));
  routes.use('/runner/*', runnerOwnerGuard());
  loginRoutes(routes, source, context);
  if (source.ingest !== undefined) ingestRoute(routes, source.ingest, context);
  if (source.offsets !== undefined) {
    offsetsRoute(routes, source.offsets, context);
  }
  if (source.runners !== undefined) {
    runnerRoutes(routes, source.runners, context);
  }
  if (source.runnerRuns !== undefined) {
    runnerRunRoutes(routes, source.runnerRuns, context);
  }
  routes.get('/version', (c) => c.json({ parserVersion: PARSER_VERSION }));
  routes.get('/me', (c) => c.json(meOf(c.get('cli'))));
  routes.post('/logout', async (c) => {
    const cli = c.get('cli');
    if (cli.kind !== 'connection') {
      return c.json({ error: RUNNER_TOKENS_ONLY_RUN }, 403);
    }
    const result = await context.fromDatabase(() =>
      source.connections.disconnect(cli.connectionId),
    );
    if (result !== undefined) return c.json(result, 503);
    return c.body(null, 204);
  });
  return routes;
}
