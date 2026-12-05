function sorted(values: readonly number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const ordered = sorted(values);
  const middle = Math.floor(ordered.length / 2);
  const upper = ordered[middle] ?? 0;
  if (ordered.length % 2 === 1) return upper;
  const lower = ordered[middle - 1] ?? 0;
  return (lower + upper) / 2;
}

export function percentile(
  values: readonly number[],
  p: number,
): number | null {
  if (values.length === 0) return null;
  const ordered = sorted(values);
  const rank = Math.min(
    ordered.length,
    Math.max(1, Math.ceil((p * ordered.length) / 100)),
  );
  return ordered[rank - 1] ?? null;
}
