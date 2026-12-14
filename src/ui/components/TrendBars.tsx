import type { CSSProperties, ReactElement } from 'react';
import { type ColumnHover, useColumnHover } from './chart-hover.ts';
import { COLUMN_STUB_PX } from './chart-math.ts';
import {
  DIMMED_OPACITY,
  GROW_UP_CLASS,
  hoverAndResize,
} from './chart-motion.ts';
import { ChartColumn, ColumnChart, ColumnTooltip } from './ColumnChart.tsx';
import {
  type Noun,
  type TooltipAlign,
  type TrendBucket,
  type TrendScale,
  alignAt,
  countText,
  trendDraw,
  trendHeights,
} from './stats-math.ts';

export type { TrendBucket, TrendScale } from './stats-math.ts';

export interface TrendBarsProps {
  label: string;
  buckets: readonly TrendBucket[];
  scale: TrendScale;
  color: string;
  height: number;
  noun?: Noun | undefined;
  smallSampleNote?: string | undefined;
}

const SMALL_SAMPLE_OPACITY = 0.4;
export const SMALL_SAMPLE = 'small sample';

const smallNote: CSSProperties = {
  margin: 'var(--fd-space-1) 0 0',
  fontSize: 'var(--fd-text-xs)',
  color: 'var(--fd-muted)',
};

function sampleText(bucket: TrendBucket, noun: Noun | undefined): string {
  const { n } = bucket;
  if (n === undefined) return '';
  const count = `n = ${noun === undefined ? String(n) : countText(n, noun)}`;
  return trendDraw(bucket) === 'small' ? `${count} · ${SMALL_SAMPLE}` : count;
}

function tooltipLines(bucket: TrendBucket, noun: Noun | undefined): string[] {
  return bucket.n === undefined || trendDraw(bucket) === 'empty'
    ? [bucket.label, bucket.text]
    : [bucket.label, bucket.text, sampleText(bucket, noun)];
}

function Column({
  bucket,
  height,
  color,
  noun,
  hover,
  align,
}: {
  bucket: TrendBucket;
  height: number;
  color: string;
  noun: Noun | undefined;
  hover: ColumnHover;
  align: TooltipAlign;
}): ReactElement {
  const draw = trendDraw(bucket);
  const opacity =
    (draw === 'small' ? SMALL_SAMPLE_OPACITY : 1) *
    (hover.dimmed ? DIMMED_OPACITY : 1);
  return (
    <ChartColumn
      hover={hover}
      tooltip={() => (
        <ColumnTooltip
          lines={tooltipLines(bucket, noun)}
          bottom={height}
          align={align}
        />
      )}
    >
      <div
        data-column=""
        data-draw={draw}
        className={GROW_UP_CLASS}
        style={{
          width: '100%',
          height: `${String(height)}px`,
          borderRadius: '4px 4px 0 0',
          background: draw === 'empty' ? 'var(--fd-line)' : color,
          opacity,
          transition: hoverAndResize('height'),
        }}
      />
    </ChartColumn>
  );
}

export function TrendBars({
  label,
  buckets,
  scale,
  color,
  height,
  noun,
  smallSampleNote,
}: TrendBarsProps): ReactElement {
  const hoverAt = useColumnHover();
  const heights = trendHeights(buckets, scale, height);
  const pale = buckets.some((bucket) => trendDraw(bucket) === 'small');
  return (
    <ColumnChart
      label={label}
      height={height}
      rows={buckets.map((bucket) => ({
        label: bucket.label,
        cells: [bucket.text, sampleText(bucket, noun)],
      }))}
      note={
        smallSampleNote !== undefined && pale ? (
          <p data-small-note="" style={smallNote}>
            {smallSampleNote}
          </p>
        ) : null
      }
    >
      {buckets.map((bucket, index) => (
        <Column
          key={index}
          bucket={bucket}
          height={heights[index] ?? COLUMN_STUB_PX}
          color={color}
          noun={noun}
          hover={hoverAt(index)}
          align={alignAt((index + 0.5) / buckets.length)}
        />
      ))}
    </ColumnChart>
  );
}
