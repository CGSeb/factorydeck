import type { TrendUnit } from '../stats/types.ts';
import type { TrendBucket } from './components/stats-math.ts';
import { mergedTitle } from './stats-view.ts';

function busiest(buckets: readonly TrendBucket[]): TrendBucket | undefined {
  let found: TrendBucket | undefined;
  for (const bucket of buckets) {
    const value = bucket.value ?? 0;
    if (value > 0 && (found === undefined || value >= (found.value ?? 0))) {
      found = bucket;
    }
  }
  return found;
}

export function mergedCaption(
  unit: TrendUnit,
  buckets: readonly TrendBucket[],
): string {
  const title = mergedTitle(unit);
  const first = buckets[0];
  const last = buckets.at(-1);
  if (first === undefined || last === undefined) return title;
  if (buckets.length === 1) return `${title}, ${first.label}`;
  const span = `${title}, ${first.label} to ${last.label}`;
  const top = busiest(buckets);
  return top === undefined ? span : `${span} · busiest ${top.label}`;
}
