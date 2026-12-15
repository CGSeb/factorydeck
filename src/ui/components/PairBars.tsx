import type { CSSProperties, ReactElement } from 'react';
import { type ColumnHover, useColumnHover } from './chart-hover.ts';
import { COLUMN_STUB_PX } from './chart-math.ts';
import {
  DIMMED_OPACITY,
  GROW_UP_CLASS,
  HOVER_FADE,
  resizing,
} from './chart-motion.ts';
import {
  type ChartSeries,
  ChartColumn,
  ColumnChart,
  ColumnTooltip,
} from './ColumnChart.tsx';
import { type TooltipAlign, alignAt } from './stats-math.ts';

export type PairSeries = ChartSeries;

export interface PairBucket {
  label: string;
  first: number;
  second: number;
  text: string;
}

export interface PairBarsProps {
  label: string;
  series: readonly [PairSeries, PairSeries];
  buckets: readonly PairBucket[];
  height: number;
}

const column: CSSProperties = {
  position: 'relative',
  flex: '1 1 0px',
  minWidth: 0,
  height: '100%',
  display: 'flex',
  alignItems: 'flex-end',
  gap: '2px',
};

export function pairHeights(
  buckets: readonly PairBucket[],
  height: number,
): [number, number][] {
  const largest = buckets.reduce(
    (max, bucket) => Math.max(max, bucket.first, bucket.second),
    0,
  );
  const scaled = (value: number): number =>
    largest <= 0 || value <= 0
      ? COLUMN_STUB_PX
      : Math.max(COLUMN_STUB_PX, (value / largest) * height);
  return buckets.map((bucket) => [scaled(bucket.first), scaled(bucket.second)]);
}

function Bar({
  value,
  height,
  color,
  series,
}: {
  value: number;
  height: number;
  color: string;
  series: string;
}): ReactElement {
  return (
    <div
      data-bar={series}
      data-draw={value > 0 ? 'full' : 'empty'}
      className={GROW_UP_CLASS}
      style={{
        flex: '1 1 0px',
        minWidth: 0,
        height: `${String(height)}px`,
        borderRadius: '3px 3px 0 0',
        background: value > 0 ? color : 'var(--fd-line)',
        transition: resizing('height'),
      }}
    />
  );
}

function Column({
  bucket,
  heights,
  series,
  hover,
  align,
}: {
  bucket: PairBucket;
  heights: [number, number];
  series: readonly [PairSeries, PairSeries];
  hover: ColumnHover;
  align: TooltipAlign;
}): ReactElement {
  const [first, second] = series;
  const [firstHeight, secondHeight] = heights;
  return (
    <ChartColumn
      marked
      hover={hover}
      style={{
        ...column,
        opacity: hover.dimmed ? DIMMED_OPACITY : 1,
        transition: HOVER_FADE,
      }}
      tooltip={() => (
        <ColumnTooltip
          lines={[bucket.label, bucket.text]}
          bottom={Math.max(firstHeight, secondHeight)}
          align={align}
        />
      )}
    >
      <Bar
        value={bucket.first}
        height={firstHeight}
        color={first.color}
        series={first.label}
      />
      <Bar
        value={bucket.second}
        height={secondHeight}
        color={second.color}
        series={second.label}
      />
    </ChartColumn>
  );
}

export function PairBars({
  label,
  series,
  buckets,
  height,
}: PairBarsProps): ReactElement {
  const hoverAt = useColumnHover();
  const heights = pairHeights(buckets, height);
  return (
    <ColumnChart
      label={label}
      height={height}
      series={series}
      rows={buckets.map((bucket) => ({
        label: bucket.label,
        cells: [bucket.first, bucket.second],
      }))}
    >
      {buckets.map((bucket, index) => (
        <Column
          key={index}
          bucket={bucket}
          heights={heights[index] ?? [COLUMN_STUB_PX, COLUMN_STUB_PX]}
          series={series}
          hover={hoverAt(index)}
          align={alignAt((index + 0.5) / buckets.length)}
        />
      ))}
    </ColumnChart>
  );
}
