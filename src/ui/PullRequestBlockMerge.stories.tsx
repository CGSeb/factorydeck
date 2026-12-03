import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { MergePullRequest } from './pull-request-api.ts';
import { HEAD_MOVED } from './pull-request-fixtures.ts';
import { never } from './questions-fixtures.ts';
import {
  ISSUE,
  PullRequestFrame,
  PullRequestHarness,
  merging,
  openMerge,
  pullRequestArgs,
} from '../test/pull-request-story.tsx';

const meta = {
  title: 'PullRequestBlock/Merge',
  component: PullRequestHarness,
  decorators: [
    (Story) => (
      <PullRequestFrame>
        <Story />
      </PullRequestFrame>
    ),
  ],
  args: pullRequestArgs(),
} satisfies Meta<typeof PullRequestHarness>;

export default meta;

type Story = StoryObj<typeof meta>;

export const MergeDialog: Story = {
  name: 'The merge dialog',
  play: async ({ canvasElement }) => {
    await openMerge(canvasElement);
    const dialog = within(document.body).getByRole('dialog', {
      name: 'Merge #84?',
    });
    await expect(dialog).toHaveTextContent(
      'The branch is deleted after the merge.',
    );
    await expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toHaveFocus();
    await expect(
      within(dialog).getByRole('button', { name: 'Merge' }),
    ).toBeEnabled();
  },
};

export const Merging: Story = {
  args: { mergePullRequest: fn<MergePullRequest>(() => never()) },
  play: async ({ canvasElement }) => {
    const canvas = await openMerge(canvasElement);
    const dialog = within(document.body).getByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Merge' }),
    );
    await expect(
      within(dialog).getByRole('button', { name: 'Merging…' }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole('button', { name: 'Ask for changes' }),
    ).toBeDisabled();
  },
};

export const Merged: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = await openMerge(canvasElement);
    await userEvent.click(
      within(within(document.body).getByRole('dialog')).getByRole('button', {
        name: 'Merge',
      }),
    );
    await expect(args.mergePullRequest).toHaveBeenCalledWith(ISSUE, 'a1b2c3d');
    await expect(
      await canvas.findByText(
        'Merged. The issue updates at the next collection.',
      ),
    ).toBeVisible();
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(
      canvas.getByRole('link', { name: '#84 feat: Import button ↗' }),
    ).toBeVisible();
  },
};

export const HeadMoved: Story = {
  name: 'Head moved',
  args: { mergePullRequest: merging(HEAD_MOVED) },
  play: async ({ canvasElement, args }) => {
    const canvas = await openMerge(canvasElement);
    await userEvent.click(
      within(within(document.body).getByRole('dialog')).getByRole('button', {
        name: 'Merge',
      }),
    );
    await expect(
      await canvas.findByText('The pull request changed: reload it'),
    ).toBeVisible();
    const merge = canvas.getByRole('button', { name: 'Merge' });
    await waitFor(() => expect(merge).toHaveFocus());
    await userEvent.click(canvas.getByRole('button', { name: 'Reload' }));
    await expect(args.readPullRequest).toHaveBeenCalledWith(ISSUE);
    await waitFor(() =>
      expect(canvasElement).not.toHaveTextContent(
        'The pull request changed: reload it',
      ),
    );
  },
};
