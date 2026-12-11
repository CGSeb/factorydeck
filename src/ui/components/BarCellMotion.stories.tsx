import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { BarCell } from './BarCell.tsx';
import { countsOf } from './chart-fixtures.ts';
import { motionStories } from './chart-stories.ts';
import { surfaceFrame } from './story-frame.ts';

const TOTAL = 16_000_000;

function Table({ totals }: { totals: readonly number[] }): ReactElement {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <caption style={{ textAlign: 'left' }}>Tokens by skill</caption>
      <tbody>
        {totals.map((total, index) => (
          <tr key={index}>
            <th scope="row" style={{ textAlign: 'left', fontWeight: 400 }}>
              {`skill-${String(index + 1)}`}
            </th>
            <td style={{ width: '60%' }}>
              <BarCell
                label={`skill-${String(index + 1)}`}
                counts={countsOf(total)}
                costUsd={total / 400_000}
                total={TOTAL}
                color="var(--fd-accent)"
                row={index}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const meta = {
  title: 'Components/BarCell/Motion',
  decorators: [surfaceFrame],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const stories = motionStories({
  before: <Table totals={[8_000_000, 4_000_000, 1_000_000]} />,
  after: <Table totals={[8_000_000, 6_000_000, 1_000_000]} />,
  grow: { selector: '[data-bar]', className: 'fd-grow', staggered: true },
  ease: {
    selector: '[data-bar]',
    property: 'width',
    changed: [1],
    unchanged: [0, 2],
  },
});

export const FirstPaintLight: Story = stories.firstPaintLight;
export const FirstPaintDark: Story = stories.firstPaintDark;
export const AfterChangeLight: Story = stories.afterChangeLight;
export const AfterChangeDark: Story = stories.afterChangeDark;
