export interface GroupColumn {
  label: string;
  width: number;
  numeric?: boolean;
  shown?: boolean;
}

export interface ShownColumn {
  label: string;
  width: number;
  numeric: boolean;
}

export function shownColumns(columns: readonly GroupColumn[]): ShownColumn[] {
  const hiddenWidth = columns
    .filter(({ shown }) => shown === false)
    .reduce((sum, { width }) => sum + width, 0);
  return columns
    .filter(({ shown }) => shown !== false)
    .map(({ label, width, numeric }, index) => ({
      label,
      width: index === 0 ? width + hiddenWidth : width,
      numeric: numeric === true,
    }));
}

export function columnWidth(column: ShownColumn): string {
  return `${String(column.width)}%`;
}
