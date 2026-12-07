import { expect } from 'vitest';
import { gitHostIssue } from '../db/schema.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import { collect } from '../git-host/collect.ts';
import { T2, calls } from './git-host.ts';
import type { OutcomeContext } from './outcome.ts';

export interface BlockerHelpers {
  collectNow: (at?: string) => Promise<void>;
  storedBlockers: () => Promise<Record<number, number[]>>;
  blockerCalls: (root: string) => Promise<string[]>;
}

export function blockerHelpers(ctx: OutcomeContext): BlockerHelpers {
  async function collectNow(at = T2): Promise<void> {
    const result = await collect(ctx.db(), {
      ...fakeCollectionInProcess(),
      now: () => new Date(at),
    });
    expect(result.failures).toEqual([]);
  }

  async function storedBlockers(): Promise<Record<number, number[]>> {
    const rows = await ctx
      .db()
      .select({
        ref: gitHostIssue.ref,
        blockedBy: gitHostIssue.blockedBy,
      })
      .from(gitHostIssue);
    return Object.fromEntries(
      rows.map((row) => [row.ref, row.blockedBy.map(Number)]),
    );
  }

  async function blockerCalls(root: string): Promise<string[]> {
    return (await calls(root))
      .map((call) => call.args.join(' '))
      .filter((args) => /blockedBy(Issues)?\(first: 50\)/.test(args));
  }
  return { collectNow, storedBlockers, blockerCalls };
}
