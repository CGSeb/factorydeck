import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { RUNNING_JOB } from './build-fixtures.ts';
import type { ReadPullRequest } from './pull-request-api.ts';
import { liveWith } from './pull-request-fixtures.ts';
import { never } from './questions-fixtures.ts';
import {
  PullRequestFrame,
  PullRequestHarness,
  pullRequestArgs,
  reading,
  shown,
} from '../test/pull-request-story.tsx';

const meta = {
  title: 'PullRequestBlock',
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

export const Passing: Story = {
  name: 'Checks passing',
  play: async ({ canvasElement }) => {
    const canvas = await shown(canvasElement);
    await expect(
      canvas.getByRole('link', { name: '#84 feat: Import button ↗' }),
    ).toHaveAttribute('target', '_blank');
    await expect(canvas.getByText('Checks passing')).toHaveAttribute(
      'data-tone',
      'success',
    );
    const merge = canvas.getByRole('button', { name: 'Merge' });
    await expect(merge).toBeEnabled();
    await expect(merge).toHaveAttribute('title', 'Squash and merge');
    await expect(
      canvas.getByRole('button', { name: 'Ask for changes' }),
    ).toBeEnabled();
  },
};

export const Failing: Story = {
  name: 'Checks failing',
  args: { readPullRequest: reading(liveWith({ checks: 'failing' })) },
  play: async ({ canvasElement }) => {
    const canvas = await shown(canvasElement);
    await expect(canvas.getByText('Checks failing')).toHaveAttribute(
      'data-tone',
      'danger',
    );
    await expect(canvas.getByRole('button', { name: 'Merge' })).toBeDisabled();
    await expect(canvasElement).toHaveTextContent('Checks are failing.');
  },
};

export const Running: Story = {
  name: 'Checks running',
  args: { readPullRequest: reading(liveWith({ checks: 'pending' })) },
  play: async ({ canvasElement }) => {
    const canvas = await shown(canvasElement);
    await expect(canvas.getByText('Checks running')).toHaveAttribute(
      'data-tone',
      'neutral',
    );
    await expect(canvas.getByRole('button', { name: 'Merge' })).toBeDisabled();
    await expect(canvasElement).toHaveTextContent('Checks are still running.');
  },
};

export const NoChecks: Story = {
  name: 'No checks',
  args: {
    readPullRequest: reading(
      liveWith({ checks: 'none', mergeMethod: 'rebase' }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await shown(canvasElement);
    await expect(canvas.getByText('No checks')).toBeVisible();
    const merge = canvas.getByRole('button', { name: 'Merge' });
    await expect(merge).toBeEnabled();
    await expect(merge).toHaveAttribute('title', 'Rebase and merge');
  },
};

export const Conflicts: Story = {
  name: 'Conflicts with the base',
  args: { readPullRequest: reading(liveWith({ mergeable: false })) },
  play: async ({ canvasElement }) => {
    const canvas = await shown(canvasElement);
    await expect(canvas.getByText('Conflicts with the base')).toHaveAttribute(
      'data-tone',
      'danger',
    );
    await expect(canvas.getByRole('button', { name: 'Merge' })).toBeDisabled();
    await expect(canvasElement).toHaveTextContent('Conflicts with the base.');
  },
};

export const Draft: Story = {
  name: 'A draft',
  args: {
    readPullRequest: reading(liveWith({ draft: true, checks: 'failing' })),
  },
  play: async ({ canvasElement }) => {
    const canvas = await shown(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Merge' })).toBeDisabled();
    await expect(canvasElement).toHaveTextContent(
      'The pull request is a draft.',
    );
    await expect(canvasElement).not.toHaveTextContent('Checks are failing.');
  },
};

export const Loading: Story = {
  args: { readPullRequest: fn<ReadPullRequest>(() => never()) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText('Loading the pull request…'),
    ).toBeVisible();
  },
};

export const ReadError: Story = {
  name: 'Read error',
  args: {
    readPullRequest: reading({ status: 'failed', message: 'Bad credentials' }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        /Could not read the pull request: Bad credentials/,
      ),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Reload' })).toBeEnabled();
  },
};

export const NoLongerOpen: Story = {
  name: 'No longer open',
  args: { readPullRequest: reading({ status: 'ok', pullRequest: null }) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(
        'The pull request is no longer open. The issue updates at the next collection.',
      ),
    ).toBeVisible();
  },
};

export const JobWorking: Story = {
  name: 'A job already working',
  args: { job: RUNNING_JOB },
  play: async ({ canvasElement }) => {
    const canvas = await shown(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Merge' })).toBeDisabled();
    await expect(
      canvas.getByRole('button', { name: 'Ask for changes' }),
    ).toBeDisabled();
    await expect(
      canvas.getAllByText('A job is already working on this issue.'),
    ).toHaveLength(1);
  },
};
