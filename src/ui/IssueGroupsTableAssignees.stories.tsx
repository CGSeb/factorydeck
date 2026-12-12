import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, within } from 'storybook/test';
import { assignees } from './components/work-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import { bugWithoutSession } from './feature-idle-fixtures.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';
import { writeGroupFolds } from './group-folds.ts';
import { ISSUE_GROUP_FOLDS } from './issue-groups-state.ts';

const meta = {
  title: 'IssueGroupsTable/Assignees',
  component: IssueGroupsTable,
  args: {
    list: featureList([bugWithoutSession], null),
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

function assigneeStory(count: number, spoken: string, shown: string): Story {
  return {
    args: {
      list: featureList(
        [{ ...bugWithoutSession, assignees: assignees(count) }],
        null,
      ),
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const header = canvas.getByRole('rowheader', { name: /^Crash on save/ });
      const list = header.querySelector('.fd-assignees');
      if (count === 0) {
        await expect(list).toBeNull();
        await expect(header).toHaveTextContent(
          'Crash on save (#71) BugNo session yet',
        );
        return;
      }
      await expect(header).toHaveAccessibleName(
        `Crash on save (#71) Bug ${spoken} No session yet Example App`,
      );
      await expect(
        list?.querySelector('[aria-hidden="true"]'),
      ).toHaveTextContent(new RegExp(`^${shown.replaceAll('+', '\\+')}$`));
      await expect(list?.previousElementSibling).toHaveTextContent('Bug');
      await expect(list?.nextElementSibling).toHaveTextContent(
        'No session yet',
      );
      await expect(list?.closest('a')).toBeNull();
    },
  };
}

export const RowWithoutAssignee = assigneeStory(0, '', '');

export const RowWithOneAssignee = assigneeStory(1, 'Assigned to ada', '@ada');

export const RowWithTwoAssignees = assigneeStory(
  2,
  'Assigned to ada, bob-the-very-long-login-of-a-builder',
  '@ada @bob-the-very-long-login-of-a-builder',
);

export const RowWithFiveAssignees = assigneeStory(
  5,
  'Assigned to ada, bob-the-very-long-login-of-a-builder and 3 more',
  '@ada @bob-the-very-long-login-of-a-builder +3',
);
