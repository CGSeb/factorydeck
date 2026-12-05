import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { assignees } from './components/work-fixtures.ts';
import { waitingOnOne, waitingOnThree } from './blocker-fixtures.ts';
import { asBug, featureList } from './feature-fixtures.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';
import { writeGroupFolds } from './group-folds.ts';
import { ISSUE_GROUP_FOLDS } from './issue-groups-state.ts';

const meta = {
  title: 'IssueGroupsTable/Waiting',
  component: IssueGroupsTable,
  args: {
    list: featureList([waitingOnOne], null),
    filters: { period: 'all', project: undefined },
    sort: 'last',
    stage: null,
  },
  decorators: [
    (Story) => {
      writeGroupFolds(ISSUE_GROUP_FOLDS, {});
      return (
        <MemoryRouter>
          <div style={{ maxWidth: 480 }}>
            <Story />
          </div>
        </MemoryRouter>
      );
    },
  ],
} satisfies Meta<typeof IssueGroupsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const RowWaitingOnOne: Story = {
  name: 'Row waiting on one issue',
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByRole('rowheader', {
      name: /^Show the cost per role/,
    });
    const badge = header.querySelector('.fd-waiting-badge');
    await expect(header).toHaveAccessibleName(
      'Show the cost per role (#80) Waiting on issue 12 No session yet',
    );
    await expect(badge?.previousElementSibling).toHaveClass('fd-issue-link');
    await expect(badge?.closest('a')).toBeNull();
    await expect(badge).toHaveAttribute('data-tone', 'warning');
    await expect(
      badge?.querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent(/^Waiting on #12$/);
  },
};

export const RowWaitingOnThree: Story = {
  name: 'Row waiting on three issues',
  args: {
    list: featureList(
      [{ ...asBug(waitingOnThree), assignees: assignees(1) }],
      null,
    ),
  },
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByRole('rowheader', {
      name: /^Export the board/,
    });
    const badge = header.querySelector('.fd-waiting-badge');
    await expect(header).toHaveAccessibleName(
      'Export the board (#81) Bug Waiting on issue 12 and 2 more Assigned to ada No session yet',
    );
    await expect(badge?.previousElementSibling).toHaveTextContent('Bug');
    await expect(badge?.nextElementSibling).toHaveClass('fd-assignees');
    await expect(
      badge?.querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent(/^Waiting on #12 \+2$/);
  },
};
