import { type CSSProperties, type ReactElement, createElement } from 'react';
import { NUMERIC_CELL } from './DataTable.tsx';

export const FIXED_COLUMNS_CLASS = 'fd-fixed-columns';

export interface TableColumn {
  label: string;
  width: string;
  numeric?: boolean;
  hiddenLabel?: boolean;
}

export interface TableLayout {
  minWidth: string;
  columns: readonly TableColumn[];
}

export function visibleColumns(
  layout: TableLayout,
  withActions: boolean,
): readonly TableColumn[] {
  return withActions
    ? layout.columns
    : layout.columns.filter(({ hiddenLabel }) => hiddenLabel !== true);
}

export function fixedTableStyle(layout: TableLayout): CSSProperties {
  return { minWidth: layout.minWidth };
}

export function ColumnHead({
  columns,
}: {
  columns: readonly TableColumn[];
}): ReactElement {
  return createElement(
    'thead',
    null,
    createElement(
      'tr',
      null,
      columns.map(({ label, numeric, hiddenLabel }) =>
        createElement(
          'th',
          {
            key: label,
            scope: 'col',
            className: numeric === true ? NUMERIC_CELL : undefined,
          },
          hiddenLabel === true
            ? createElement('span', { className: 'fd-visually-hidden' }, label)
            : label,
        ),
      ),
    ),
  );
}

export function ColumnWidths({
  columns,
}: {
  columns: readonly TableColumn[];
}): ReactElement {
  return createElement(
    'colgroup',
    null,
    columns.map(({ label, width }) =>
      createElement('col', {
        key: label,
        style: width === '' ? undefined : { width },
      }),
    ),
  );
}
