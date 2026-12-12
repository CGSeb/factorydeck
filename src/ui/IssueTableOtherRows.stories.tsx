import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { boardFeatures } from './feature-board-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import { featureColumns } from './features-table.ts';
import { IssueTableOtherRows } from './IssueTableOtherRows.tsx';

function cellsOf(canvasElement: HTMLElement, header: string): string[] {
  const row = within(canvasElement).getByRole('rowheader', {
    name: header,
  }).parentElement;
  if (row === null) throw new Error(`No row ${header}`);
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
}

const meta = {
  component: IssueTableOtherRows,
  args: { list: featureList(boardFeatures), columns: featureColumns(false) },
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
    await expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Issue', 'Sessions', 'Tokens']);
    await expect(cellsOf(canvasElement, 'No work item')).toEqual([
      '',
      '2',
      '',
      '',
      expect.stringMatching(/^900\.0K/),
      '',
      '',
    ]);
    await expect(cellsOf(canvasElement, 'Total')).toEqual([
      '',
      '26',
      '',
      '',
      expect.stringMatching(/^27\.6M/),
      '',
      '',
    ]);
  },
};

export const TotalOnly: Story = {
  args: { list: featureList(boardFeatures, null) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('rowheader', { name: 'No work item' }),
    ).toBeNull();
    await expect(cellsOf(canvasElement, 'Total')).toEqual([
      '',
      '24',
      '',
      '',
      expect.stringMatching(/^26\.7M/),
      '',
      '',
    ]);
  },
};

export const WithProjectColumn: Story = {
  args: { columns: featureColumns(true) },
  play: async ({ canvasElement }) => {
    await expect(cellsOf(canvasElement, 'Total')).toEqual([
      '',
      '',
      '26',
      '',
      '',
      expect.stringMatching(/^27\.6M/),
      '',
      '',
    ]);
  },
};
