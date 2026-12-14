import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement, ReactNode } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { useColumnHover } from './chart-hover.ts';
import { alignAt } from './stats-math.ts';
import {
  type ChartSeries,
  ChartColumn,
  ColumnChart,
  ColumnTooltip,
} from './ColumnChart.tsx';
import { surfaceFrame } from './story-frame.ts';

const HEIGHT = 56;

const SERIES: ChartSeries[] = [
  { label: 'Opened', color: 'var(--fd-chart-bar)' },
  { label: 'Closed', color: 'var(--fd-success)' },
];

function DemoChart({
  values,
  series,
  note,
}: {
  values: readonly number[];
  series?: readonly ChartSeries[];
  note?: ReactNode;
}): ReactElement {
  const hoverAt = useColumnHover();
  const largest = Math.max(1, ...values);
  const rows = values.map((value, index) => ({
    label: `W${String(index + 1)}`,
    cells: series === undefined ? [value] : series.map(() => value),
  }));
  return (
    <ColumnChart
      label="Issues per week"
      height={HEIGHT}
      rows={rows}
      series={series}
      note={note}
    >
      {values.map((value, index) => {
        const hover = hoverAt(index);
        const px = Math.max(2, (value / largest) * HEIGHT);
        return (
          <ChartColumn
            key={index}
            hover={hover}
            tooltip={() => (
              <ColumnTooltip
                lines={[rows[index]?.label ?? '', `${String(value)} issues`]}
                bottom={px}
                align={alignAt((index + 0.5) / values.length)}
              />
            )}
          >
            <div
              data-column=""
              style={{
                height: `${String(px)}px`,
                borderRadius: '4px 4px 0 0',
                background: 'var(--fd-chart-bar)',
                opacity: hover.dimmed ? 0.45 : 1,
              }}
            />
          </ChartColumn>
        );
      })}
    </ColumnChart>
  );
}

const meta = {
  title: 'Components/ColumnChart',
  component: DemoChart,
  decorators: [surfaceFrame],
  args: { values: [3, 5, 2, 0, 6] },
} satisfies Meta<typeof DemoChart>;

export default meta;

type Story = StoryObj<typeof meta>;

function labels(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('[data-labels] > span')].map(
    (label) => label.textContent,
  );
}

export const FewBuckets: Story = {
  name: 'Few buckets, every label',
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('img', { name: 'Issues per week' }),
    ).toBeInTheDocument();
    await expect(labels(canvasElement)).toEqual(['W1', 'W2', 'W3', 'W4', 'W5']);
    await expect(
      canvasElement.querySelector('[data-labels]')?.getAttribute('data-labels'),
    ).toBe('every');
    await expect(within(canvasElement).getAllByRole('row')).toHaveLength(5);
  },
};

export const ManyBuckets: Story = {
  name: 'Many buckets, labels at the ends',
  args: { values: [3, 5, 2, 0, 6, 8, 4, 7, 9, 5, 10, 6] },
  play: async ({ canvasElement }) => {
    await expect(labels(canvasElement)).toEqual(['W1', 'W12']);
  },
};

export const WithSeries: Story = {
  name: 'With a legend of series',
  args: { series: SERIES },
  play: async ({ canvasElement }) => {
    const legend = canvasElement.querySelector('[data-legend]');
    await expect(legend?.textContent).toBe('OpenedClosed');
    await expect(
      within(canvasElement).getAllByRole('columnheader'),
    ).toHaveLength(2);
  },
};

export const WithNote: Story = {
  name: 'With a note',
  args: { note: <p data-note="">Pale weeks have a small sample.</p> },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('Pale weeks have a small sample.'),
    ).toBeInTheDocument();
  },
};

export const Empty: Story = {
  name: 'No buckets',
  args: { values: [], note: <p>No issue yet.</p> },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-labels]')).toBeNull();
    await expect(within(canvasElement).queryByRole('table')).toBeNull();
  },
};

export const Hovered: Story = {
  name: 'Hovered column',
  play: async ({ canvasElement }) => {
    const bars = [
      ...canvasElement.querySelectorAll<HTMLElement>('[data-column]'),
    ];
    const column = bars[1]?.parentElement;
    if (column == null) throw new Error('No column');
    await userEvent.hover(column);
    const tooltip = column.querySelector('[data-tooltip]');
    await expect(
      [...(tooltip?.children ?? [])].map((line) => line.textContent),
    ).toEqual(['W2', '5 issues']);
    await expect(bars[0]).toHaveStyle({ opacity: '0.45' });
    await expect(bars[1]).toHaveStyle({ opacity: '1' });
  },
};
