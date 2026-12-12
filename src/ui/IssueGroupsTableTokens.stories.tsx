import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { GroupedCard } from './components/GroupedTables.tsx';
import { groupNoteTexts } from './components/grouped-story.ts';
import { boardFeatures } from './feature-board-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import type { ListGroup } from './features-list.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';
import { type GroupFolds, writeGroupFolds } from './group-folds.ts';
import { ISSUE_GROUP_FOLDS } from './issue-groups-state.ts';

const meta = {
  title: 'IssueGroupsTable/Tokens',
  component: IssueGroupsTable,
  args: {
    list: featureList(boardFeatures),
    filters: { period: 'all', project: undefined },
    sort: 'last',
    stage: null,
  },
  decorators: [
    (Story, { parameters }) => {
      writeGroupFolds(
        ISSUE_GROUP_FOLDS,
        (parameters as { groupFolds?: GroupFolds<ListGroup> }).groupFolds ?? {},
      );
      return (
        <MemoryRouter>
          <GroupedCard label="Issues" look="band">
            <Story />
          </GroupedCard>
        </MemoryRouter>
      );
    },
  ],
} satisfies Meta<typeof IssueGroupsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const GroupTokens: Story = {
  name: 'Each group header with its tokens',
  parameters: { groupFolds: { merged: 'folded' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const merged = canvas.getByRole('button', { name: /^Merged \d+$/ });
    await expect(merged).toHaveAttribute('aria-expanded', 'false');
    await expect(merged).not.toHaveTextContent('tokens');
    const notes = groupNoteTexts(canvasElement);
    await expect(notes).toHaveLength(
      canvasElement.querySelectorAll('.fd-group-toggle').length,
    );
    for (const note of notes) await expect(note).toMatch(/ tokens$/);
    const heading = canvas.getByRole('heading', { level: 2, name: /^Merged/ });
    const tokens = heading.querySelector('.fd-group-note [aria-describedby]');
    await expect(tokens).not.toBeNull();
    await expect(tokens?.closest('.fd-group-toggle')).toBeNull();
    await expect(canvas.queryByRole('table', { name: 'Merged' })).toBeNull();
  },
};
