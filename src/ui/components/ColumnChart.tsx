import type { CSSProperties, ReactElement, ReactNode } from 'react';
import type { ColumnHover } from './chart-hover.ts';
import {
  EVERY_LABEL_MAX_BUCKETS,
  edgeLabels,
  visuallyHidden,
} from './chart-math.ts';
import {
  chartTooltip,
  chartTooltipLabel,
  chartTooltipValue,
  tooltipAlign,
} from './chart-tooltip.ts';
import { dotStyle } from './label-styles.ts';
import type { TooltipAlign } from './stats-math.ts';

/** A series of a chart with several values per bucket, named in its legend. */
export interface ChartSeries {
  label: string;
  color: string;
}

/** One bucket of a column chart: its axis label and what its row of the spoken table says. */
export interface ChartRow {
  label: string;
  cells: readonly (string | number)[];
}

export interface ColumnChartProps {
  label: string;
  /** Height of the columns' row, in px. */
  height: number;
  rows: readonly ChartRow[];
  /** Shown as a legend above the chart and as the header of the spoken table. */
  series?: readonly ChartSeries[] | undefined;
  /** Shown under the chart. */
  note?: ReactNode;
  children: ReactNode;
}

export interface ChartColumnProps {
  hover: ColumnHover;
  tooltip: () => ReactNode;
  style?: CSSProperties;
  /** Marks the column itself with `data-column`, for charts whose column holds several marks. */
  marked?: boolean;
  children: ReactNode;
}

export interface ColumnTooltipProps {
  lines: readonly string[];
  /** Height of the column under the tooltip, in px. */
  bottom: number;
  align: TooltipAlign;
  zIndex?: number;
}

const COLUMN_GAP = '6px';

const columns: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: COLUMN_GAP,
};

export const columnStyle: CSSProperties = {
  position: 'relative',
  flex: '1 1 0px',
  minWidth: 0,
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'flex-end',
};

const labelRow: CSSProperties = {
  display: 'flex',
  gap: COLUMN_GAP,
  marginTop: 'var(--fd-space-1)',
  fontSize: 'var(--fd-text-xs)',
  color: 'var(--fd-muted)',
  fontVariantNumeric: 'tabular-nums',
};

const columnLabel: CSSProperties = {
  flex: '1 1 0px',
  minWidth: 0,
  textAlign: 'center',
  whiteSpace: 'nowrap',
};

const legend: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: '6px 18px',
  margin: '0 0 var(--fd-space-2)',
  padding: 0,
  listStyle: 'none',
  fontSize: 'var(--fd-text-xs)',
  color: 'var(--fd-ink-2)',
};

const legendItem: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
};

function Labels({ rows }: { rows: readonly ChartRow[] }): ReactElement | null {
  const shown = edgeLabels(rows);
  if (shown.length === 0) return null;
  const every = rows.length <= EVERY_LABEL_MAX_BUCKETS;
  return (
    <div
      data-labels={every ? 'every' : 'ends'}
      style={
        every ? labelRow : { ...labelRow, justifyContent: 'space-between' }
      }
    >
      {shown.map((row, index) => (
        <span
          key={`${String(index)} ${row.label}`}
          style={every ? columnLabel : undefined}
        >
          {row.label}
        </span>
      ))}
    </div>
  );
}

function Legend({ series }: { series: readonly ChartSeries[] }): ReactElement {
  return (
    <ul data-legend="" style={legend}>
      {series.map((item) => (
        <li key={item.label} style={legendItem}>
          <span aria-hidden="true" style={dotStyle(9, '2px', item.color)} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function SpokenTable({
  label,
  rows,
  series,
}: {
  label: string;
  rows: readonly ChartRow[];
  series: readonly ChartSeries[] | undefined;
}): ReactElement {
  return (
    <div style={visuallyHidden}>
      <table aria-label={label}>
        {series === undefined ? null : (
          <thead>
            <tr>
              <td />
              {series.map((item) => (
                <th key={item.label} scope="col">
                  {item.label}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${String(index)} ${row.label}`}>
              <th scope="row">{row.label}</th>
              {row.cells.map((cell, at) => (
                <td key={at}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The frame of a column chart: its legend, the columns over their axis
 * labels as one image, a note, and the same figures as a table for screen
 * readers.
 */
export function ColumnChart({
  label,
  height,
  rows,
  series,
  note,
  children,
}: ColumnChartProps): ReactElement {
  return (
    <div style={{ position: 'relative', minWidth: 0 }}>
      {series === undefined ? null : <Legend series={series} />}
      <div role="img" aria-label={label}>
        <div style={{ ...columns, height: `${String(height)}px` }}>
          {children}
        </div>
        <Labels rows={rows} />
      </div>
      {note}
      {rows.length > 0 ? (
        <SpokenTable label={label} rows={rows} series={series} />
      ) : null}
    </div>
  );
}

/** One column of a column chart: it reports its hover and shows its tooltip while hovered. */
export function ChartColumn({
  hover,
  tooltip,
  style = columnStyle,
  marked = false,
  children,
}: ChartColumnProps): ReactElement {
  return (
    <div
      data-column={marked ? '' : undefined}
      style={style}
      onPointerEnter={() => {
        hover.onHover(true);
      }}
      onPointerLeave={() => {
        hover.onHover(false);
      }}
    >
      {hover.hovered ? tooltip() : null}
      {children}
    </div>
  );
}

/** The tooltip above a hovered column: its label, then one line per value. */
export function ColumnTooltip({
  lines,
  bottom,
  align,
  zIndex,
}: ColumnTooltipProps): ReactElement {
  const [first, ...rest] = lines;
  return (
    <span
      data-tooltip=""
      aria-hidden="true"
      style={{
        ...chartTooltip,
        position: 'absolute',
        ...(zIndex === undefined ? undefined : { zIndex }),
        ...tooltipAlign[align],
        bottom: `calc(${String(bottom)}px + var(--fd-space-2))`,
      }}
    >
      <span style={chartTooltipLabel}>{first}</span>
      {rest.map((line) => (
        <span key={line} style={chartTooltipValue}>
          {line}
        </span>
      ))}
    </span>
  );
}
