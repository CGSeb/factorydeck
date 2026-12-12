import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { FeatureList } from '../features/types.ts';
import { assignees } from './components/work-fixtures.ts';
import {
  blockedRow,
  blockerAt,
  mergedBlocker,
  waitingOnOne,
  waitingOnThree,
} from './blocker-fixtures.ts';
import { asBug, featureList } from './feature-fixtures.ts';
import {
  IssueGroupsTable,
  type IssueGroupsTableProps,
} from './IssueGroupsTable.tsx';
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
      'Show the cost per role (#80) Waiting on issue 12 No session yet Example App',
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
      'Export the board (#81) Bug Waiting on issue 12 and 2 more Assigned to ada No session yet Example App',
    );
    await expect(badge?.previousElementSibling).toHaveTextContent('Bug');
    await expect(badge?.nextElementSibling).toHaveClass('fd-assignees');
    await expect(
      badge?.querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent(/^Waiting on #12 \+2$/);
  },
};

const readyBlocked = blockedRow(84, 'Group by day', {
  stage: 'ready',
  blockedBy: [blockerAt(20, 'ready'), blockerAt(21, 'working')],
});

export const RowPopover: Story = {
  name: 'Row Waiting on pop-up',
  args: { list: featureList([readyBlocked], null) },
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByRole('rowheader', {
      name: /^Group by day/,
    });
    await userEvent.click(
      within(header).getByRole('button', {
        name: 'Waiting on issue 20 and 1 more',
      }),
    );
    const dialog = await within(header).findByRole('dialog', {
      name: 'Waiting on 2 issues',
    });
    await expect(
      within(dialog).getByRole('link', { name: '#20 Blocker 20' }),
    ).toHaveAttribute(
      'href',
      `/features/20?project=${encodeURIComponent(readyBlocked.project)}&period=all`,
    );
    await expect(within(dialog).queryByRole('button')).toBeNull();
    await expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((line) => line.textContent),
    ).toEqual(['#20 Blocker 20Ready', '#21 Blocker 21Working']);
  },
};

const rowReload = { next: (): void => undefined };

function ReloadingTable(
  props: Omit<IssueGroupsTableProps, 'list'> & {
    lists: readonly FeatureList[];
  },
): ReactElement {
  const { lists, ...rest } = props;
  const [step, setStep] = useState(0);
  useEffect(() => {
    rowReload.next = () => {
      setStep(1);
    };
  }, []);
  const list = lists[step] ?? lists[0];
  if (list === undefined) throw new Error('No list');
  return <IssueGroupsTable {...rest} list={list} />;
}

export const RowNoLongerWaiting: Story = {
  name: 'Row no longer waiting',
  render: (args) => (
    <ReloadingTable
      {...args}
      lists={[
        featureList([readyBlocked], null),
        featureList(
          [{ ...readyBlocked, blockedBy: [mergedBlocker(20)] }],
          null,
        ),
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const badge = canvas.getByRole('button', {
      name: 'Waiting on issue 20 and 1 more',
    });
    await userEvent.click(badge);
    await canvas.findByRole('dialog');
    badge.focus();
    rowReload.next();
    await waitFor(() =>
      expect(canvas.queryByRole('button', { name: /^Waiting on/ })).toBeNull(),
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(
      canvas.getByRole('link', { name: 'Group by day (#84)' }),
    ).toHaveFocus();
  },
};
