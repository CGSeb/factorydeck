import { expect, it } from 'vitest';
import { createTestDatabase } from './postgres.ts';

it('lets a test database be closed more than once', async () => {
  const { db, close } = await createTestDatabase();
  await db.execute('select 1');
  await Promise.all([close(), close()]);
  await expect(close()).resolves.toBeUndefined();
});
