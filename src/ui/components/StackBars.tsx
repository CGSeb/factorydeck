import type { ReactElement } from 'react';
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
  columnStyle,
} from './ColumnChart.tsx';
import { type TooltipAlign, alignAt } from './stats-math.ts';

export interface StackBucket {
  label: string;
  values: readonly number[];
  text: string;
}

export interface StackBarsProps {
  label: string;
  series: readonly ChartSeries[];
  buckets: readonly StackBucket[];
  height: number;
}

function total(bucket: StackBucket): number {
  return bucket.values.reduce((sum, value) => sum + Math.max(0, value), 0);
}

export function stackHeight(
  bucket: StackBucket,
  largest: number,
  height: number,
): number {
  const sum = total(bucket);
  if (sum <= 0 || largest <= 0) return COLUMN_STUB_PX;
  return Math.max(COLUMN_STUB_PX, (sum / largest) * height);
}

function Stack({
  bucket,
  series,
  px,
}: {
  bucket: StackBucket;
  series: readonly ChartSeries[];
  px: number;
}): ReactElement {
  const sum = total(bucket);
  if (sum <= 0) {
    return (
      <div
        data-stack=""
        data-draw="empty"
        className={GROW_UP_CLASS}
        style={{
          height: `${String(px)}px`,
          borderRadius: '4px 4px 0 0',
          background: 'var(--fd-line)',
          transition: resizing('height'),
        }}
      />
    );
  }
  return (
    <div
      data-stack=""
      data-draw="full"
      className={GROW_UP_CLASS}
      style={{
        height: `${String(px)}px`,
        display: 'flex',
        flexDirection: 'column-reverse',
        borderRadius: '4px 4px 0 0',
        overflow: 'hidden',
        transition: resizing('height'),
      }}
    >
      {series.map((item, index) => {
        const value = bucket.values[index] ?? 0;
        return value > 0 ? (
          <div
            key={item.label}
            data-segment={item.label}
            style={{
              height: `${String((value / sum) * px)}px`,
              background: item.color,
              transition: resizing('height'),
            }}
          />
        ) : null;
      })}
    </div>
  );
}

function Column({
  bucket,
  series,
  px,
  hover,
  align,
}: {
  bucket: StackBucket;
  series: readonly ChartSeries[];
  px: number;
  hover: ColumnHover;
  align: TooltipAlign;
}): ReactElement {
  return (
    <ChartColumn
      marked
      hover={hover}
      style={{
        ...columnStyle,
        opacity: hover.dimmed ? DIMMED_OPACITY : 1,
        transition: HOVER_FADE,
      }}
      tooltip={() => (
        <ColumnTooltip
          lines={[bucket.label, bucket.text]}
          bottom={px}
          align={align}
        />
      )}
    >
      <Stack bucket={bucket} series={series} px={px} />
    </ChartColumn>
  );
}

export function StackBars({
  label,
  series,
  buckets,
  height,
}: StackBarsProps): ReactElement {
  const hoverAt = useColumnHover();
  const largest = buckets.reduce(
    (max, bucket) => Math.max(max, total(bucket)),
    0,
  );
  return (
    <ColumnChart
      label={label}
      height={height}
      series={series}
      rows={buckets.map((bucket) => ({
        label: bucket.label,
        cells: series.map((_, at) => bucket.values[at] ?? 0),
      }))}
    >
      {buckets.map((bucket, index) => (
        <Column
          key={index}
          bucket={bucket}
          series={series}
          px={stackHeight(bucket, largest, height)}
          hover={hoverAt(index)}
          align={alignAt((index + 0.5) / buckets.length)}
        />
      ))}
    </ColumnChart>
  );
}
