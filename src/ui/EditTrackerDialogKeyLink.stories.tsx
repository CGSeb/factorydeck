import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { EditTrackerDialog } from './EditTrackerDialog.tsx';
import { JIRA_TOKEN_URL, LINEAR_KEY_URL } from './token-links.ts';
import {
  jiraConnection,
  renamedConnection,
  savingTracker,
  someConnections,
} from './trackers-fixtures.ts';
import {
  CANCEL,
  JIRA_TOKEN_HINT,
  JIRA_TOKEN_LINK,
  LINEAR_KEY_HINT,
  LINEAR_KEY_LINK,
} from './trackers-view.ts';

const [acme] = someConnections;

const meta = {
  component: EditTrackerDialog,
  title: 'EditTrackerDialog/Key link',
  args: {
    connection: acme ?? renamedConnection,
    secretKey: true,
    saveTracker: fn(
      savingTracker({ status: 'saved', connection: renamedConnection }),
    ),
    onSaved: fn(),
    onMissing: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof EditTrackerDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

async function tabToLink(
  canvasElement: HTMLElement,
  name: string,
  href: string,
): Promise<void> {
  const canvas = within(canvasElement);
  const link = canvas.getByRole('link', {
    name: `${name} (opens in a new tab)`,
  });
  await expect(link).toHaveAttribute('href', href);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(canvas.getByLabelText('Name')).toHaveFocus();
  await userEvent.tab({ shift: true });
  await expect(link).toHaveFocus();
  await userEvent.tab({ shift: true });
  await expect(canvas.getByRole('button', { name: CANCEL })).toHaveFocus();
  await userEvent.tab();
  await expect(link).toHaveFocus();
  await userEvent.tab();
  await expect(canvas.getByLabelText('Name')).toHaveFocus();
}

export const Linear: Story = {
  name: 'Linear: the help line starts with a link, a tab stop before Name',
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('dialog'),
    ).toHaveAccessibleDescription(LINEAR_KEY_HINT);
    await tabToLink(canvasElement, LINEAR_KEY_LINK, LINEAR_KEY_URL);
  },
};

export const Jira: Story = {
  name: 'Jira: the help line starts with a link, a tab stop before Name',
  args: { connection: jiraConnection },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('dialog'),
    ).toHaveAccessibleDescription(
      `${JIRA_TOKEN_HINT} Site: acme.atlassian.net`,
    );
    await tabToLink(canvasElement, JIRA_TOKEN_LINK, JIRA_TOKEN_URL);
  },
};
