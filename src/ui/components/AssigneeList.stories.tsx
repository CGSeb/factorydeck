import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { AssigneeList } from './AssigneeList.tsx';
import { surfaceFrame } from './story-frame.ts';
import { assignees } from './work-fixtures.ts';

const meta = {
  title: 'Components/AssigneeList',
  component: AssigneeList,
  decorators: [
    surfaceFrame,
    (Story) => (
      <div style={{ maxWidth: 240 }}>
        <Story />
      </div>
    ),
  ],
  args: { assignees: assignees(1) },
} satisfies Meta<typeof AssigneeList>;

export default meta;

type Story = StoryObj<typeof meta>;

function partsOf(canvasElement: HTMLElement): {
  shown: Element | null;
  spoken: Element | null;
} {
  return {
    shown: canvasElement.querySelector('.fd-assignees [aria-hidden="true"]'),
    spoken: canvasElement.querySelector('.fd-assignees .fd-visually-hidden'),
  };
}

export const OneAssignee: Story = {
  name: 'One assignee',
  play: async ({ canvasElement }) => {
    const { shown, spoken } = partsOf(canvasElement);
    await expect(shown).toHaveTextContent(/^@ada$/);
    await expect(spoken).toHaveTextContent(/^Assigned to ada$/);
  },
};

export const TwoAssignees: Story = {
  name: 'Two assignees',
  args: { assignees: assignees(2) },
  play: async ({ canvasElement }) => {
    const { shown, spoken } = partsOf(canvasElement);
    await expect(shown).toHaveTextContent(
      /^@ada @bob-the-very-long-login-of-a-builder$/,
    );
    await expect(spoken).toHaveTextContent(
      /^Assigned to ada, bob-the-very-long-login-of-a-builder$/,
    );
  },
};

export const FiveAssignees: Story = {
  name: 'Five assignees',
  args: { assignees: assignees(5) },
  play: async ({ canvasElement }) => {
    const { shown, spoken } = partsOf(canvasElement);
    await expect(shown).toHaveTextContent(
      /^@ada @bob-the-very-long-login-of-a-builder \+3$/,
    );
    await expect(spoken).toHaveTextContent(
      /^Assigned to ada, bob-the-very-long-login-of-a-builder and 3 more$/,
    );
  },
};
