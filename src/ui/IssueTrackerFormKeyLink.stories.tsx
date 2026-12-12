import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { IssueTrackerForm } from './IssueTrackerForm.tsx';
import { optionsLoaderOf } from './project-tracker-fixtures.ts';
import { LINEAR_KEY_URL } from './token-links.ts';
import {
  editedTracker,
  savedAs,
  trackerFromBody,
} from './tracker-form-fixtures.ts';
import { LINEAR_KEY_LINK } from './trackers-view.ts';
import { someConnections } from './trackers-fixtures.ts';

const meta = {
  component: IssueTrackerForm,
  title: 'IssueTrackerForm/Key link',
  args: {
    project: { id: 1, name: 'Billing' },
    tracker: editedTracker,
    connections: someConnections,
    loadTrackerOptions: fn(optionsLoaderOf()),
    saveProjectTracker: fn(savedAs(trackerFromBody)),
    onSaved: fn(),
    onCancel: fn(),
    onChanged: fn(),
  },
} satisfies Meta<typeof IssueTrackerForm>;

export default meta;

type Story = StoryObj<typeof meta>;

async function expectKeyLink(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const link = canvas.getByRole('link', {
    name: `${LINEAR_KEY_LINK} (opens in a new tab)`,
  });
  await expect(link).toHaveAttribute('href', LINEAR_KEY_URL);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  const field = canvas.getByLabelText('Own API key');
  await expect(field.nextElementSibling).toContainElement(link);
}

export const FieldEnabled: Story = {
  name: 'Own API key enabled: the Linear link under the field',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Own API key')).toBeEnabled();
    await expectKeyLink(canvasElement);
    const link = canvas.getByRole('link', {
      name: `${LINEAR_KEY_LINK} (opens in a new tab)`,
    });
    link.addEventListener('click', (event) => {
      event.preventDefault();
    });
    await userEvent.click(link);
    await expect(canvas.getByLabelText('Own API key')).toHaveValue('');
    await expect(args.onChanged).not.toHaveBeenCalledWith(true);
  },
};

export const FieldDisabled: Story = {
  name: 'Own API key disabled: the Linear link still shows',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("Remove the project's key"));
    await expect(canvas.getByLabelText('Own API key')).toBeDisabled();
    await expectKeyLink(canvasElement);
  },
};
