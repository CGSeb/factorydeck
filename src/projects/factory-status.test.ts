import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { project, rootRemote, session, subAgent } from '../db/schema.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { factoryStatus } from './remove.ts';

const SHOP = 'github.com/owner/shop';
const STRAY = 'github.com/owner/stray';
const LATE = 'github.com/owner/late';

let db: Database;
let close: () => Promise<void>;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase({ linkRoots: false }));
});

afterEach(async () => {
  await close();
});

function status() {
  return factoryStatus(db, () => Promise.resolve(true));
}

function addShop() {
  return db.insert(project).values({
    name: 'Shop',
    slug: 'shop',
    remote: SHOP,
    createdAt: new Date('2026-03-01T09:00:00Z'),
  });
}

describe('factory status of the welcome screen', () => {
  it('has no session while none belongs to a project', async () => {
    await db.insert(rootRemote).values({ root: '/work/stray', remote: STRAY });
    await db.insert(session).values([
      { id: 'a', project: '/work/stray' },
      { id: 'b', project: '/work/no-remote' },
      { id: 'c', project: 'unassigned', remote: SHOP.replace('shop', 'cli') },
    ]);
    expect((await status()).hasSessions).toBe(false);
    await addShop();
    expect(await status()).toMatchObject({
      hasSessions: false,
      projects: [{ project: 'shop', name: 'Shop' }],
    });
  });

  it('has sessions once the remote of a root is a project remote', async () => {
    await addShop();
    await db.insert(rootRemote).values({ root: '/work/shop', remote: SHOP });
    await db.insert(session).values({ id: 'a', project: '/work/shop' });
    expect((await status()).hasSessions).toBe(true);
  });

  it('has sessions once the remote a CLI sent is a project remote', async () => {
    await addShop();
    await db
      .insert(session)
      .values({ id: 'a', project: 'unassigned', remote: SHOP });
    expect((await status()).hasSessions).toBe(true);
  });

  it('counts the remotes not added yet, from main sessions, without the sessions of no remote', async () => {
    expect((await status()).pendingRemoteCount).toBe(0);
    await addShop();
    await db.insert(rootRemote).values([
      { root: '/work/shop', remote: SHOP },
      { root: '/work/stray', remote: STRAY },
    ]);
    await db.insert(session).values([
      { id: 'a', project: '/work/shop' },
      { id: 'b', project: '/work/stray' },
      { id: 'c', project: '/work/stray' },
      { id: 'd', project: '/work/no-remote' },
    ]);
    await db.insert(subAgent).values({ sessionId: 'a', id: 'agent-1' });
    expect((await status()).pendingRemoteCount).toBe(1);
    await db
      .insert(session)
      .values({ id: 'e', project: 'unassigned', remote: LATE });
    expect((await status()).pendingRemoteCount).toBe(2);
  });
});
