import { afterAll } from 'vitest';
import { clearJobEnvironment } from './job-environment.ts';
import { settleScratchDrops } from './scratch-drops.ts';
import { dropFreeDatabases } from './scratch-pool.ts';

clearJobEnvironment(process.env);

afterAll(async () => {
  await dropFreeDatabases();
  await settleScratchDrops();
});
