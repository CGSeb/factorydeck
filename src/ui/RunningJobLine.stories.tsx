import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { renderAnchor } from './components/link.ts';
import { RUNNERS_NOW, runningJob } from './runners-fixtures.ts';
import { RunningJobLine } from './RunningJobLine.tsx';

const meta = {
  component: RunningJobLine,
  args: {
    job: runningJob(41),
    now: RUNNERS_NOW,
    renderLink: renderAnchor,
  },
  decorators: [
    (Story) => (
      <ul className="fd-runner-jobs" style={{ maxWidth: '24rem' }}>
        <li>
          <Story />
        </li>
      </ul>
    ),
  ],
} satisfies Meta<typeof RunningJobLine>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Running: Story = {
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', {
      name: 'Build Sample feature 41 (#41)',
    });
    await expect(link).toHaveAttribute('href', '/jobs/41');
    await expect(within(link).getByText('42 min')).toBeVisible();
    await expect(
      within(link).getByText('Building · Alpha · job 41'),
    ).toBeVisible();
    await expect(link.querySelector('.fd-runner-job-dot')).toHaveAttribute(
      'data-phase',
      'running',
    );
  },
};

export const AnswerOnBug: Story = {
  name: 'An answer job on a bug',
  args: { job: runningJob(51, { kind: 'answer', issueKind: 'bug' }) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', {
        name: 'Answer and fix Sample feature 51 (#51)',
      }),
    ).toHaveAttribute('href', '/jobs/51');
  },
};

export const AnswerOnFeature: Story = {
  name: 'An answer job on a feature',
  args: { job: runningJob(52, { kind: 'answer', issueKind: 'feature' }) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', {
        name: 'Answer and build Sample feature 52 (#52)',
      }),
    ).toHaveAttribute('href', '/jobs/52');
  },
};

export const Changes: Story = {
  name: 'A changes job on a pull request',
  args: { job: runningJob(53, { kind: 'changes', pullRequest: 57 }) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', {
        name: 'Changes on #57 for Sample feature 53 (#53)',
      }),
    ).toHaveAttribute('href', '/jobs/53');
  },
};

export const LongTitle: Story = {
  name: 'A long title cut to two lines',
  args: {
    job: runningJob(50, {
      issue: {
        number: 50,
        reference: '50',
        title:
          'Sample feature with a very long title that goes on and on well past two lines of the card',
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const title = canvasElement.querySelector('.fd-runner-job-title');
    await expect(title).toHaveAttribute(
      'title',
      'Sample feature with a very long title that goes on and on well past two lines of the card (#50)',
    );
  },
};

export const Paused: Story = {
  args: { job: runningJob(48, { pausedUntil: '2026-03-12T14:05:00Z' }) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/^Paused · Resumes 12 Mar, \d\d:\d\d$/),
    ).toHaveAttribute('data-tone', 'warning');
    await expect(
      canvasElement.querySelector('.fd-runner-job-dot'),
    ).toHaveAttribute('data-phase', 'paused');
  },
};

export const Cancelling: Story = {
  args: { job: runningJob(49, { cancelRequested: true }) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('Cancelling…'),
    ).toHaveAttribute('data-tone', 'danger');
    await expect(
      canvasElement.querySelector('.fd-runner-job-dot'),
    ).toHaveAttribute('data-phase', 'cancelling');
  },
};
