import { describe, expect, it } from 'vitest';
import { encryptSecret } from '../team/token-cipher.ts';
import {
  accessTokenAnswer,
  installationAnswer,
  storeApp,
} from '../test/github-app.ts';
import {
  DEFAULT_CIPHERTEXT,
  KEY,
  LATER,
  LOOKUP,
  REMOTE,
  START,
  type AppTokensTest,
  mintPath,
  row,
  useAppTokens,
  withDefault,
} from '../test/github-app-tokens.ts';
import { waitForLockWaiter } from '../test/team-status.ts';
import { resolveToken } from './project-token.ts';
import { removeApp } from './store.ts';

const t: AppTokensTest = useAppTokens();

describe('the effective token with a GitHub App', () => {
  it("keeps the project's own token, without calling GitHub", async () => {
    await storeApp(t.db, { key: KEY });
    const own = encryptSecret(
      KEY,
      { kind: 'project', projectId: 7 },
      'own-token',
    );
    expect(await t.opened(t.service(), { ciphertext: own })).toEqual({
      ok: true,
      token: 'own-token',
    });
    expect(t.api.calls).toEqual([]);
  });

  it('uses an installation token when the app is installed on the repository', async () => {
    await storeApp(t.db, { key: KEY, removals: 2 });
    t.api.answer('GET', LOOKUP, installationAnswer(77));
    t.api.answer('POST', mintPath(77), accessTokenAnswer('ghs_one', LATER));
    const app = t.service();

    expect(
      await resolveToken(t.db, row({ appRemovals: 2, ...withDefault() }), app),
    ).toMatchObject({ source: 'app', remote: REMOTE, removals: 2 });
    expect(await t.opened(app, { appRemovals: 2, ...withDefault() })).toEqual({
      ok: true,
      token: 'ghs_one',
    });
    expect(t.api.calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `GET ${LOOKUP}`,
      `POST ${mintPath(77)}`,
    ]);
    expect(t.api.calls[0]?.authorization).toMatch(
      /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/,
    );
    expect(t.api.calls[1]?.body).toEqual({ repositories: ['shop'] });
    expect(await t.repositoryRows()).toEqual([
      { remote: REMOTE, installationId: 77, checkedAt: START },
    ]);
  });

  it('reuses the token until 5 minutes before it expires, and the lookup for 10 minutes', async () => {
    await storeApp(t.db, { key: KEY });
    t.api.answer('GET', LOOKUP, installationAnswer(77));
    t.api.answer(
      'POST',
      mintPath(77),
      accessTokenAnswer('ghs_one', '2026-03-12T10:20:00Z'),
      accessTokenAnswer('ghs_two', LATER),
    );
    const app = t.service();
    expect(await t.opened(app)).toEqual({ ok: true, token: 'ghs_one' });
    t.clock = new Date('2026-03-12T10:09:59.000Z');
    expect(await t.opened(app)).toEqual({ ok: true, token: 'ghs_one' });
    expect(t.api.calls).toHaveLength(2);
    t.clock = new Date('2026-03-12T10:15:00.000Z');
    expect(await t.opened(app)).toEqual({ ok: true, token: 'ghs_two' });
    expect(t.api.calls.map(({ path }) => path)).toEqual([
      LOOKUP,
      mintPath(77),
      LOOKUP,
      mintPath(77),
    ]);
  });

  it('falls through to the default token when the app is not installed', async () => {
    await storeApp(t.db, { key: KEY });
    t.api.answer('GET', LOOKUP, {
      status: 404,
      body: { message: 'Not Found' },
    });
    const app = t.service();
    expect(await resolveToken(t.db, row(withDefault()), app)).toEqual({
      source: 'default',
      host: 'github.com',
      ciphertext: DEFAULT_CIPHERTEXT,
      removals: 3,
    });
    expect(await t.opened(app, withDefault())).toEqual({
      ok: true,
      token: 'default-token',
    });
    expect(await resolveToken(t.db, row(), app)).toBeUndefined();
    expect(t.api.calls).toHaveLength(1);
    expect(await t.repositoryRows()).toEqual([
      { remote: REMOTE, installationId: null, checkedAt: START },
    ]);
  });

  it('looks up again once its row is 10 minutes old', async () => {
    await storeApp(t.db, { key: KEY });
    t.api.answer(
      'GET',
      LOOKUP,
      { status: 404, body: {} },
      installationAnswer(78),
    );
    t.api.answer('POST', mintPath(78), accessTokenAnswer('ghs_new', LATER));
    const app = t.service();
    expect(await t.opened(app, withDefault())).toEqual({
      ok: true,
      token: 'default-token',
    });
    t.clock = new Date('2026-03-12T10:10:00.000Z');
    expect(await t.opened(app, withDefault())).toEqual({
      ok: true,
      token: 'ghs_new',
    });
    expect(await t.repositoryRows()).toEqual([
      { remote: REMOTE, installationId: 78, checkedAt: t.clock },
    ]);
  });

  it('drops the row on a 404 to the token request and looks up once more', async () => {
    await storeApp(t.db, { key: KEY });
    t.api.answer('GET', LOOKUP, installationAnswer(77), installationAnswer(78));
    t.api.answer('POST', mintPath(77), { status: 404, body: {} });
    t.api.answer('POST', mintPath(78), accessTokenAnswer('ghs_moved', LATER));
    expect(await t.opened(t.service())).toEqual({
      ok: true,
      token: 'ghs_moved',
    });
    expect(t.api.calls.map(({ path }) => path)).toEqual([
      LOOKUP,
      mintPath(77),
      LOOKUP,
      mintPath(78),
    ]);
    expect(await t.repositoryRows()).toEqual([
      { remote: REMOTE, installationId: 78, checkedAt: START },
    ]);
  });

  it('falls through to the default token when the second lookup finds no installation', async () => {
    await storeApp(t.db, { key: KEY });
    t.api.answer('GET', LOOKUP, installationAnswer(77), {
      status: 404,
      body: {},
    });
    t.api.answer('POST', mintPath(77), { status: 404, body: {} });
    const app = t.service();
    expect(await t.opened(app, withDefault())).toEqual({
      ok: true,
      token: 'default-token',
    });
    expect(await t.repositoryRows()).toEqual([
      { remote: REMOTE, installationId: null, checkedAt: START },
    ]);
  });

  it('says the project has no token when it then has no default token either', async () => {
    await storeApp(t.db, { key: KEY });
    t.api.answer('GET', LOOKUP, installationAnswer(77), {
      status: 404,
      body: {},
    });
    t.api.answer('POST', mintPath(77), { status: 404, body: {} });
    expect(await t.opened(t.service())).toEqual({
      ok: false,
      error: 'No git host token for Shop',
    });
  });

  it('ignores the app for a project on another host, or without an app stored', async () => {
    const app = t.service();
    expect(
      await resolveToken(
        t.db,
        row({ remote: 'gitlab.com/group/shop', appRemovals: null }),
        app,
      ),
    ).toBeUndefined();
    expect(
      await t.opened(app, { appRemovals: null, ...withDefault() }),
    ).toEqual({
      ok: true,
      token: 'default-token',
    });
    expect(t.api.calls).toEqual([]);
  });

  it('writes no row once the app was removed during the lookup', async () => {
    await storeApp(t.db, { key: KEY });
    t.api.answer('GET', LOOKUP, async () => {
      await storeApp(t.db, { key: KEY, removals: 1 });
      return installationAnswer(77);
    });
    const app = t.service();
    await app.lookup(t.db, REMOTE);
    expect(await t.repositoryRows()).toEqual([]);
  });

  it('holds a removal until a lookup written in a transaction commits, then deletes its row', async () => {
    await storeApp(t.db, { key: KEY });
    t.api.answer('GET', LOOKUP, installationAnswer(77));
    const app = t.service();
    let removal: Promise<void> | undefined;
    await t.db.transaction(async (tx) => {
      await app.lookup(tx, REMOTE);
      removal = removeApp(t.db);
      await waitForLockWaiter(tx);
    });
    await removal;
    expect(await t.repositoryRows()).toEqual([]);
  });
});
