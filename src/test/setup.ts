import { afterAll } from 'vitest';
import { clearJobEnvironment } from './job-environment.ts';
import { settleScratchDrops } from './scratch-drops.ts';

clearJobEnvironment(process.env);

afterAll(settleScratchDrops);
