import { type CSSProperties, type ReactElement, useState } from 'react';
import { COLUMN_STUB_PX, visuallyHidden } from './chart-math.ts';
import { GROW_UP_CLASS, resizing } from './chart-motion.ts';
import { dotStyle } from './label-styles.ts';
import type { PairSeries } from './PairBars.tsx';
import { type TooltipAlign, alignAt } from './stats-math.ts';
import {
  COLUMN_GAP,
  ColumnTooltip,
  DIMMED_OPACITY,
  TrendLabels,
} from './TrendBars.tsx';

export interface StackBucket {
  label: string;
  values: readonly number[];
  text: string;
}

export interface StackBarsProps {
  label: string;
  series: readonly PairSeries[];
  buckets: readonly StackBucket[];
  height: number;
}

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

const columns: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: COLUMN_GAP,
};

const column: CSSProperties = {
  position: 'relative',
  flex: '1 1 0px',
  minWidth: 0,
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'flex-end',
};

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

function Legend({ series }: { series: readonly PairSeries[] }): ReactElement {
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

function Table({
  label,
  series,
  buckets,
}: Omit<StackBarsProps, 'height'>): ReactElement {
  return (
    <div style={visuallyHidden}>
      <table aria-label={label}>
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
        <tbody>
          {buckets.map((bucket, index) => (
            <tr key={`${String(index)} ${bucket.label}`}>
              <th scope="row">{bucket.label}</th>
              {series.map((item, at) => (
                <td key={item.label}>{bucket.values[at] ?? 0}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Stack({
  bucket,
  series,
  px,
}: {
  bucket: StackBucket;
  series: readonly PairSeries[];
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
  hovered,
  dimmed,
  align,
  onHover,
}: {
  bucket: StackBucket;
  series: readonly PairSeries[];
  px: number;
  hovered: boolean;
  dimmed: boolean;
  align: TooltipAlign;
  onHover: (hovered: boolean) => void;
}): ReactElement {
  return (
    <div
      data-column=""
      style={{
        ...column,
        opacity: dimmed ? DIMMED_OPACITY : 1,
        transition: 'opacity var(--fd-motion-press) var(--fd-ease)',
      }}
      onPointerEnter={() => {
        onHover(true);
      }}
      onPointerLeave={() => {
        onHover(false);
      }}
    >
      {hovered ? (
        <ColumnTooltip
          lines={[bucket.label, bucket.text]}
          bottom={px}
          align={align}
        />
      ) : null}
      <Stack bucket={bucket} series={series} px={px} />
    </div>
  );
}

export function StackBars({
  label,
  series,
  buckets,
  height,
}: StackBarsProps): ReactElement {
  const [hovered, setHovered] = useState<number | null>(null);
  const largest = buckets.reduce(
    (max, bucket) => Math.max(max, total(bucket)),
    0,
  );
  return (
    <div style={{ position: 'relative', minWidth: 0 }}>
      <Legend series={series} />
      <div role="img" aria-label={label}>
        <div style={{ ...columns, height: `${String(height)}px` }}>
          {buckets.map((bucket, index) => (
            <Column
              key={index}
              bucket={bucket}
              series={series}
              px={stackHeight(bucket, largest, height)}
              hovered={hovered === index}
              dimmed={hovered !== null && hovered !== index}
              align={alignAt((index + 0.5) / buckets.length)}
              onHover={(on) => {
                setHovered((current) =>
                  on ? index : current === index ? null : current,
                );
              }}
            />
          ))}
        </div>
        <TrendLabels buckets={buckets} />
      </div>
      {buckets.length > 0 ? (
        <Table label={label} series={series} buckets={buckets} />
      ) : null}
    </div>
  );
}
