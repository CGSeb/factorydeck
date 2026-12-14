import { sql } from 'drizzle-orm';
import { addCost, text } from '../features/values.ts';
import { costOf } from '../pricing.ts';
import { addCounts, countsOf, emptyCounts, totalTokens } from './tokens.ts';
import type { TokenCounts } from './types.ts';

/** Sums of the four token counts of `api_call a`, named as `countsOf` reads them. */
export const TOKEN_SUMS = sql`sum(a.input_tokens) as input,
  sum(a.cache_write_tokens) as cache_write,
  sum(a.cache_read_tokens) as cache_read,
  sum(a.output_tokens) as output`;

/** The model, the call count and the token sums, for a query grouped by `a.model`. */
export const CALL_SUMS = sql`a.model,
  count(*) as calls,
  ${TOKEN_SUMS}`;

export interface Usage {
  apiCalls: number;
  tokens: number;
  tokenCounts: TokenCounts;
  costUsd: number | null;
}

export function emptyUsage(): Usage {
  return { apiCalls: 0, tokens: 0, tokenCounts: emptyCounts(), costUsd: null };
}

export function addUsage<T extends Usage>(
  usage: T,
  counts: TokenCounts,
  calls: number,
  cost: number | undefined,
): T {
  usage.apiCalls += calls;
  usage.tokens += totalTokens(counts);
  addCounts(usage.tokenCounts, counts);
  usage.costUsd = addCost(usage.costUsd, cost);
  return usage;
}

/** Adds a row selected with `CALL_SUMS`, priced by its model. */
export function addUsageRow<T extends Usage>(
  usage: T,
  row: Record<string, unknown>,
): T {
  const counts = countsOf(row);
  return addUsage(
    usage,
    counts,
    Number(row['calls']),
    costOf(text(row['model']), counts),
  );
}
