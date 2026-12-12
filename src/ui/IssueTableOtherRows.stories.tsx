import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { boardFeatures } from './feature-board-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import { IssueTableOtherRows } from './IssueTableOtherRows.tsx';
import { titled } from './row-title.ts';
import { bugBoardFeatures } from './overview-fixtures.ts';

function cellsOf(canvasElement: HTMLElement, header: string): string[] {
  const row = within(canvasElement).getByRole('rowheader', {
    name: titled(header),
  }).parentElement;
  if (row === null) throw new Error(`No row ${header}`);
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
}

const meta = {
  component: IssueTableOtherRows,
  args: { list: featureList(boardFeatures) },
  decorators: [
    (Story) => (
      <div className="fd-table-scroll">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof IssueTableOtherRows>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithNoWorkItem: Story = {
  play: async ({ canvasElement }) => {
    const table = within(canvasElement).getByRole('table', { name: 'Total' });
    await expect(within(table).queryAllByRole('columnheader')).toHaveLength(0);
    await expect(cellsOf(canvasElement, 'No work item')).toEqual([
      '2 sessions',
      expect.stringMatching(/^900\.0K.* tokens$/),
    ]);
    await expect(cellsOf(canvasElement, 'Total')).toEqual([
      '26 sessions',
      expect.stringMatching(/^27\.6M.* tokens$/),
    ]);
  },
};

export const TotalOnly: Story = {
  args: { list: featureList(boardFeatures, null) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('rowheader', { name: titled('No work item') }),
    ).toBeNull();
    await expect(cellsOf(canvasElement, 'Total')).toEqual([
      '24 sessions',
      expect.stringMatching(/^26\.7M.* tokens$/),
    ]);
  },
};

export const ListedTotals: Story = {
  args: {
    list: featureList(bugBoardFeatures, undefined, {
      bugTickets: true,
      kind: 'not-bug',
    }),
  },
  play: async ({ canvasElement }) => {
    await expect(cellsOf(canvasElement, 'No work item')).toEqual([
      '2 sessions',
      expect.stringMatching(/^900\.0K.* tokens$/),
    ]);
    await expect(cellsOf(canvasElement, 'Total')).toEqual([
      '16 sessions',
      expect.stringMatching(/^15\.3M.* tokens$/),
    ]);
  },
};
