import { sql } from 'drizzle-orm';
import { addCost, text } from '../features/values.ts';
import { addCounts, countsOf, emptyCounts } from '../overview/tokens.ts';
import type { TokenCounts } from '../overview/types.ts';
import { TOKEN_SUMS } from '../overview/usage.ts';
import { costOf } from '../pricing.ts';

export interface Usage {
  tokens: TokenCounts;
  costUsd: number | null;
}

export function emptyUsage(costUsd: number | null): Usage {
  return { tokens: emptyCounts(), costUsd };
}

export function usageBy(
  rows: Record<string, unknown>[],
  key: string,
): Map<string, Usage> {
  const usages = new Map<string, Usage>();
  for (const row of rows) {
    const id = text(row[key]);
    const usage = usages.get(id) ?? emptyUsage(null);
    const counts = countsOf(row);
    addCounts(usage.tokens, counts);
    usage.costUsd = addCost(usage.costUsd, costOf(text(row['model']), counts));
    usages.set(id, usage);
  }
  return usages;
}

export const USAGE_SUMS = sql`a.model, ${TOKEN_SUMS}`;
