import type { CSSProperties, ReactElement } from 'react';
import { formatBucket, formatCount, formatTokens } from '../format.ts';
import { type ColumnHover, useColumnHover } from './chart-hover.ts';
import { columnHeights } from './chart-math.ts';
import {
  DIMMED_OPACITY,
  GROW_UP_CLASS,
  hoverAndResize,
} from './chart-motion.ts';
import { ChartColumn, ColumnChart, ColumnTooltip } from './ColumnChart.tsx';
import type { TooltipAlign } from './stats-math.ts';
import type { TokenCounts } from './token-amount.ts';

export interface DayBucket {
  label: string;
  value: number;
  counts?: TokenCounts;
  costUsd?: number | null;
}

export interface DayBarsProps {
  label: string;
  buckets: readonly DayBucket[];
  color: string;
  height: number;
  showValues?: boolean;
}

const VALUE_ROW_PX = 18;

const TOOLTIP_Z_INDEX = 2;

const columnValue: CSSProperties = {
  overflow: 'hidden',
  marginBottom: '4px',
  fontSize: '11px',
  lineHeight: '14px',
  color: 'var(--fd-ink-2)',
  textAlign: 'center',
  whiteSpace: 'nowrap',
  fontVariantNumeric: 'tabular-nums',
};

function tooltipAlign(index: number, length: number): TooltipAlign {
  if (length > 2 && index === 0) return 'start';
  if (length > 2 && index === length - 1) return 'end';
  return 'center';
}

function bucketValue(bucket: DayBucket): string {
  return bucket.counts === undefined
    ? formatCount(bucket.value)
    : `${formatTokens(bucket.value)} tokens`;
}

function Column({
  bucket,
  height,
  color,
  showValue,
  hover,
  align,
}: {
  bucket: DayBucket;
  height: number;
  color: string;
  showValue: boolean;
  hover: ColumnHover;
  align: TooltipAlign;
}): ReactElement {
  return (
    <ChartColumn
      hover={hover}
      tooltip={() => (
        <ColumnTooltip
          lines={[formatBucket(bucket.label), bucketValue(bucket)]}
          bottom={height + (showValue ? VALUE_ROW_PX : 0)}
          align={align}
          zIndex={TOOLTIP_Z_INDEX}
        />
      )}
    >
      {showValue ? (
        <span data-value="" style={columnValue}>
          {formatCount(bucket.value)}
        </span>
      ) : null}
      <div
        data-column=""
        className={GROW_UP_CLASS}
        style={{
          width: '100%',
          height: `${String(height)}px`,
          borderRadius: '4px 4px 0 0',
          background: color,
          opacity: hover.dimmed ? DIMMED_OPACITY : 1,
          transition: hoverAndResize('height'),
        }}
      />
    </ChartColumn>
  );
}

export function DayBars({
  label,
  buckets,
  color,
  height,
  showValues = false,
}: DayBarsProps): ReactElement {
  const hoverAt = useColumnHover();
  const heights = columnHeights(
    buckets.map((bucket) => bucket.value),
    height,
  );
  return (
    <ColumnChart
      label={label}
      height={height + (showValues ? VALUE_ROW_PX : 0)}
      rows={buckets.map((bucket) => ({
        label: formatBucket(bucket.label),
        cells: [bucketValue(bucket)],
      }))}
    >
      {buckets.map((bucket, index) => (
        <Column
          key={index}
          bucket={bucket}
          height={heights[index] ?? 0}
          color={color}
          showValue={showValues}
          hover={hoverAt(index)}
          align={tooltipAlign(index, buckets.length)}
        />
      ))}
    </ColumnChart>
  );
}
