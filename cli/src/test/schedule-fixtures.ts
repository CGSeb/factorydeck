import { afterEach, beforeEach, expect } from 'vitest';
import {
  type FakeContext,
  type Ran,
  fakeContext,
  removeContext,
  runIn,
} from './fake-context.ts';
import type { FakeScheduler } from './fake-scheduler.ts';

export class Scheduled {
  #context: FakeContext | undefined;

  get context(): FakeContext {
    if (this.#context === undefined) throw new Error('No context yet');
    return this.#context;
  }

  async start(): Promise<void> {
    this.#context = await fakeContext();
  }

  use(platform: NodeJS.Platform, scheduler: FakeScheduler): void {
    this.context.platform = platform;
    this.context.runScheduler = scheduler.run;
  }

  install(): Promise<Ran> {
    return runIn(this.context, ['schedule', 'install']);
  }

  uninstall(): Promise<Ran> {
    return runIn(this.context, ['schedule', 'uninstall']);
  }

  async shown(): Promise<string | undefined> {
    const ran = await runIn(this.context, ['status']);
    expect(ran.code).toBe(0);
    return ran.stdout.find((line) => line.startsWith('Schedule:'));
  }
}

export function useScheduled(): Scheduled {
  const scheduled = new Scheduled();
  beforeEach(() => scheduled.start());
  afterEach(() => removeContext(scheduled.context));
  return scheduled;
}

export function done(line: string): Ran {
  return { code: 0, stdout: [line], stderr: [] };
}

export function failed(line: string): Ran {
  return { code: 1, stdout: [], stderr: [line] };
}

export const SCHEDULED = done('Scheduled every 10 minutes.');
export const REMOVED = done('Schedule removed.');
export const NOTHING = done('No schedule installed.');
