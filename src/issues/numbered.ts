export type Numbered<T extends { number: number | null }> = T & {
  number: number;
};

export function numbered<T extends { number: number | null }>(
  rows: readonly T[],
): Numbered<T>[] {
  return rows.filter((row): row is Numbered<T> => row.number !== null);
}
