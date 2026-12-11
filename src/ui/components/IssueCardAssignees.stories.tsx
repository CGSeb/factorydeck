import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { IssueCard } from './IssueCard.tsx';
import { surfaceFrame } from './story-frame.ts';
import { assignees, card } from './work-fixtures.ts';

const meta = {
  title: 'Components/IssueCard/Assignees',
  component: IssueCard,
  decorators: [
    surfaceFrame,
    (Story) => (
      <div style={{ maxWidth: 720 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    ...card(42, 'Export the session table as CSV'),
    showProject: true,
    badge: { kind: 'stage', stage: 'in-review' },
  },
} satisfies Meta<typeof IssueCard>;

export default meta;

type Story = StoryObj<typeof meta>;

function assigneesOf(canvasElement: HTMLElement): HTMLElement | null {
  return canvasElement.querySelector<HTMLElement>(
    '.fd-issue-card-badges > .fd-assignees',
  );
}

export const NoAssignee: Story = {
  name: 'No assignee',
  args: { assignees: [] },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.fd-assignees')).toBeNull();
    await expect(
      within(canvasElement).queryByText(/Assigned to/),
    ).not.toBeInTheDocument();
  },
};

export const OneAssignee: Story = {
  name: 'One assignee',
  args: { assignees: assignees(1) },
  play: async ({ canvasElement }) => {
    const list = assigneesOf(canvasElement);
    await expect(list?.previousElementSibling).toHaveTextContent('In review');
    await expect(list?.querySelector('[aria-hidden="true"]')).toHaveTextContent(
      /^@ada$/,
    );
    await expect(
      within(canvasElement).getByText('Assigned to ada'),
    ).toHaveClass('fd-visually-hidden');
  },
};

export const TwoAssignees: Story = {
  name: 'Two assignees',
  args: { assignees: assignees(2) },
  play: async ({ canvasElement }) => {
    await expect(
      assigneesOf(canvasElement)?.querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent(/^@ada @bob-the-very-long-login-of-a-builder$/);
    await expect(
      within(canvasElement).getByText(
        'Assigned to ada, bob-the-very-long-login-of-a-builder',
      ),
    ).toBeInTheDocument();
  },
};

export const FiveAssignees: Story = {
  name: 'Five assignees',
  args: {
    assignees: assignees(5),
    sessions: 3,
    badge: [
      { kind: 'bug' },
      { kind: 'serenity', report: { score: 88, threshold: 80 } },
    ],
  },
  play: async ({ canvasElement }) => {
    const list = assigneesOf(canvasElement);
    await expect(list?.parentElement?.lastElementChild).toBe(list);
    await expect(list?.parentElement?.previousElementSibling).toHaveTextContent(
      /3 sessions/,
    );
    await expect(list?.querySelector('[aria-hidden="true"]')).toHaveTextContent(
      /^@ada @bob-the-very-long-login-of-a-builder \+3$/,
    );
    await expect(
      within(canvasElement).getByText(
        'Assigned to ada, bob-the-very-long-login-of-a-builder and 3 more',
      ),
    ).toBeInTheDocument();
  },
};
