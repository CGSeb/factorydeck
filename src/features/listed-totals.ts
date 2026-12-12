import { addCounts, emptyCounts } from '../overview/tokens.ts';
import { type AllocatedPart, totalsOf } from './shares.ts';
import type { FeatureTotals } from './types.ts';

type PricedGroup = AllocatedPart['group'];

function listedWeights(
  parts: readonly AllocatedPart[],
  listed: ReadonlySet<string>,
): Map<PricedGroup, number | 'whole'> {
  const weights = new Map<PricedGroup, number>();
  const partial = new Set<PricedGroup>();
  for (const { group, key, weight } of parts) {
    if (key !== null && !listed.has(key)) {
      partial.add(group);
      continue;
    }
    weights.set(group, (weights.get(group) ?? 0) + weight);
  }
  return new Map(
    [...weights].map(([group, weight]) => [
      group,
      partial.has(group) ? weight : 'whole',
    ]),
  );
}

export function listedTotalsOf(
  parts: readonly AllocatedPart[],
  listed: ReadonlySet<string>,
): FeatureTotals {
  return totalsOf(
    [...listedWeights(parts, listed)].map(([group, weight]) =>
      weight === 'whole'
        ? group
        : {
            sessionId: group.sessionId,
            calls: group.calls,
            tokens: group.tokens * weight,
            counts: addCounts(emptyCounts(), group.counts, weight),
            costUsd:
              group.costUsd === undefined ? undefined : group.costUsd * weight,
          },
    ),
  );
}
