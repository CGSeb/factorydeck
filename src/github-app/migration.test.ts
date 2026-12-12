import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { account, githubApp, githubAppRepository } from '../db/schema.ts';
import { createTestDatabase } from '../test/postgres.ts';

let db: Database;
let close: () => Promise<void>;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
});

afterEach(async () => {
  await close();
});

const FULL = `(host, app_id, slug, name, owner_login, owner_type, html_url, client_id,
  private_key_ciphertext, client_secret_ciphertext, created_at)`;

function fullRow(host: string): string {
  return `('${host}', 1, 's', 'n', 'o', 'User', 'https://github.com/apps/s', 'c', 'k', 'x', now())`;
}

async function refused(text: string): Promise<string> {
  try {
    await db.execute(sql.raw(text));
  } catch (error) {
    const cause = (error as { cause?: { constraint?: string } }).cause;
    return cause?.constraint ?? 'refused';
  }
  return 'accepted';
}

describe('the github_app migration', () => {
  it('creates github_app with its checks and removals at 0', async () => {
    await db.execute(
      sql.raw(`insert into github_app ${FULL} values ${fullRow('github.com')}`),
    );
    const [row] = await db.select().from(githubApp);
    expect(row).toMatchObject({ host: 'github.com', appId: 1, removals: 0 });
    await db.delete(githubApp);
    expect(
      await refused(
        `insert into github_app ${FULL} values ${fullRow('gitlab.com')}`,
      ),
    ).toBe('github_app_host');
    expect(
      await refused(
        `insert into github_app (host, app_id) values ('github.com', 1)`,
      ),
    ).toBe('github_app_set_together');
    expect(
      await refused(`insert into github_app (host) values ('github.com')`),
    ).toBe('accepted');
    expect(
      await refused(`insert into github_app (host) values ('github.com')`),
    ).toBe('github_app_pkey');
  });

  it('empties created_by when its account is deleted', async () => {
    const [ada] = await db
      .insert(account)
      .values({
        email: 'ada@example.test',
        name: 'Ada',
        passwordHash: 'x',
        role: 'manager',
        active: true,
        createdAt: new Date(),
      })
      .returning({ id: account.id });
    await db.insert(githubApp).values({
      host: 'github.com',
      appId: 1,
      slug: 's',
      name: 'n',
      ownerLogin: 'o',
      ownerType: 'User',
      htmlUrl: 'https://github.com/apps/s',
      clientId: 'c',
      privateKeyCiphertext: 'k',
      clientSecretCiphertext: 'x',
      createdAt: new Date(),
      createdBy: ada?.id ?? null,
    });
    await db.delete(account);
    const [row] = await db.select().from(githubApp);
    expect(row?.createdBy).toBeNull();
    expect(row?.appId).toBe(1);
  });

  it('creates github_app_repository keyed by remote', async () => {
    const checkedAt = new Date('2026-03-12T10:00:00.000Z');
    await db.insert(githubAppRepository).values([
      { remote: 'github.com/o/a', installationId: 5, checkedAt },
      { remote: 'github.com/o/b', installationId: null, checkedAt },
    ]);
    expect(
      await refused(
        `insert into github_app_repository (remote, checked_at) values ('github.com/o/a', now())`,
      ),
    ).toBe('github_app_repository_pkey');
    expect(
      await refused(
        `insert into github_app_repository (remote) values ('github.com/o/c')`,
      ),
    ).toBe('refused');
  });
});
