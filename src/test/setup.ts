import { afterAll } from 'vitest';
import { clearJobEnvironment } from './job-environment.ts';
import { settleScratchDrops } from './scratch-drops.ts';
import { dropFreeDatabases } from './scratch-pool.ts';
import { installStressDelays, STRESS_SEED_VARIABLE } from './stress-delay.ts';

clearJobEnvironment(process.env);

const stressSeed = process.env[STRESS_SEED_VARIABLE];
if (stressSeed !== undefined) installStressDelays(Number(stressSeed));

afterAll(async () => {
  await dropFreeDatabases();
  await settleScratchDrops();
});
