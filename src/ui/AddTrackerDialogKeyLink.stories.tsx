import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { AddTrackerDialog } from './AddTrackerDialog.tsx';
import { JIRA_TOKEN_URL, LINEAR_KEY_URL } from './token-links.ts';
import { addedConnection, addingTracker } from './trackers-fixtures.ts';
import {
  ADD_CONNECTION,
  JIRA_TOKEN_HINT,
  JIRA_TOKEN_LINK,
  LINEAR_KEY_HINT,
  LINEAR_KEY_LINK,
} from './trackers-view.ts';

const meta = {
  component: AddTrackerDialog,
  title: 'AddTrackerDialog/Key link',
  args: {
    addTracker: fn(
      addingTracker({ status: 'added', connection: addedConnection }),
    ),
    onAdded: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof AddTrackerDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

async function expectKeyLink(
  canvasElement: HTMLElement,
  name: string,
  href: string,
): Promise<HTMLElement> {
  const link = within(canvasElement).getByRole('link', {
    name: `${name} (opens in a new tab)`,
  });
  await expect(link).toHaveAttribute('href', href);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  return link;
}

export const Linear: Story = {
  name: 'Linear: the help line starts with a link, a tab stop after Kind',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', { name: ADD_CONNECTION });
    await expect(dialog).toHaveAccessibleDescription(LINEAR_KEY_HINT);
    const link = await expectKeyLink(
      canvasElement,
      LINEAR_KEY_LINK,
      LINEAR_KEY_URL,
    );
    const linear = canvas.getByRole('button', { name: 'Linear' });
    await expect(linear).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'Jira' })).toHaveFocus();
    await userEvent.tab();
    await expect(link).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByLabelText('Name')).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(link).toHaveFocus();
  },
};

export const Jira: Story = {
  name: 'Jira: the help line starts with a link, a tab stop after Kind',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const jira = canvas.getByRole('button', { name: 'Jira' });
    await userEvent.click(jira);
    const dialog = canvas.getByRole('dialog', { name: ADD_CONNECTION });
    await expect(dialog).toHaveAccessibleDescription(JIRA_TOKEN_HINT);
    const link = await expectKeyLink(
      canvasElement,
      JIRA_TOKEN_LINK,
      JIRA_TOKEN_URL,
    );
    await expect(jira).toHaveFocus();
    await userEvent.tab();
    await expect(link).toHaveFocus();
  },
};
