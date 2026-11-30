import type { TestProject } from 'vitest/node';
import { postgresUrl } from './postgres-url.ts';
import {
  dropRunDatabases,
  holdLease,
  newRunId,
  sweepStaleDatabases,
} from './scratch-runs.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    /** The id in the names of this run's scratch databases; empty when the run holds no lease. */
    testRun: string;
  }
}

function warn(action: string, error: unknown): void {
  const reason = error instanceof Error ? error.message : String(error);
  console.warn(`Scratch databases: could not ${action} (${reason}).`);
}

/**
 * Takes the lease of this run, clears what dead runs left over, and once every test file is done, drops what this run did not.
 * None of it fails the run: tests that need no database run without a server, and the others report it themselves.
 */
export default async function setup(
  project: TestProject,
): Promise<(() => Promise<void>) | undefined> {
  const run = newRunId();
  let server: string;
  let lease: Awaited<ReturnType<typeof holdLease>>;
  try {
    server = postgresUrl();
    lease = await holdLease(server, run);
  } catch (error) {
    project.provide('testRun', '');
    warn('take the lease of this run', error);
    return undefined;
  }
  project.provide('testRun', run);
  try {
    const { dropped, remaining } = await sweepStaleDatabases(server);
    if (dropped.length > 0) {
      console.log(
        `Scratch databases: dropped ${String(dropped.length)} left over by earlier runs, ${String(remaining)} still to drop.`,
      );
    }
  } catch (error) {
    warn('drop those left over by earlier runs', error);
  }
  return async () => {
    try {
      await dropRunDatabases(server, run);
    } catch (error) {
      warn('drop those of this run', error);
    } finally {
      await lease.release();
    }
  };
}
