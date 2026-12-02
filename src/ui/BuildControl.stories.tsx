import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { IssueJob } from '../runners/job-types.ts';
import type { BuildIssue } from './build-api.ts';
import {
  BuildControl,
  BuildMessage,
  type BuildVariant,
} from './BuildControl.tsx';
import {
  CANCELLING_JOB,
  HAS_JOB,
  QUEUED_JOB,
  RUNNING_JOB,
  queuedAnswer,
} from './build-fixtures.ts';
import { useBuilds } from './use-builds.ts';

const ISSUE = { project: '/home/dev/example-app', number: 60 };

function noReload(): void {
  return undefined;
}

function BuildHarness({
  buildIssue,
  job,
  buildable,
  variant,
}: {
  buildIssue: BuildIssue;
  job: IssueJob | null;
  buildable: boolean;
  variant: BuildVariant;
}): ReactElement {
  const builds = useBuilds(buildIssue, job, noReload);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <BuildControl
        issue={ISSUE}
        job={job}
        buildable={buildable}
        builds={builds}
        variant={variant}
      />
      <BuildMessage issue={ISSUE} builds={builds} variant={variant} />
    </div>
  );
}

const meta = {
  title: 'BuildControl',
  component: BuildHarness,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
  args: {
    buildIssue: fn<BuildIssue>((key) => Promise.resolve(queuedAnswer(key))),
    job: null,
    buildable: true,
    variant: 'page',
  },
} satisfies Meta<typeof BuildHarness>;

export default meta;

type Story = StoryObj<typeof meta>;

export const PageButton: Story = {
  name: 'Build button on a page',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Build' }));
    await expect(args.buildIssue).toHaveBeenCalledWith(ISSUE);
    const link = await canvas.findByRole('link', { name: 'Queued' });
    await expect(link).toHaveAttribute('href', '/jobs/160');
    await waitFor(() => expect(link).toHaveFocus());
  },
};

export const CardButton: Story = {
  name: 'Build button on a card',
  args: { variant: 'card' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Build issue #60' }),
    );
    await expect(args.buildIssue).toHaveBeenCalledWith(ISSUE);
    await expect(
      await canvas.findByRole('link', { name: 'Queued job of issue #60' }),
    ).toHaveAttribute('data-tone', 'neutral');
  },
};

export const Queuing: Story = {
  name: 'Queuing…',
  args: { buildIssue: fn<BuildIssue>(() => new Promise(() => undefined)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Build' }));
    const button = canvas.getByRole('button', { name: 'Queuing…' });
    await expect(button).toBeDisabled();
  },
};

export const Queued: Story = {
  args: { job: QUEUED_JOB, buildable: false },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'Queued' });
    await expect(link).toHaveAttribute('href', '/jobs/31');
    await expect(link).toHaveAttribute('data-tone', 'neutral');
  },
};

export const Building: Story = {
  args: { job: RUNNING_JOB, buildable: false },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'Building' });
    await expect(link).toHaveAttribute('data-tone', 'info');
  },
};

export const Cancelling: Story = {
  name: 'Cancelling…',
  args: { job: CANCELLING_JOB, buildable: false },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', {
      name: 'Cancelling…',
    });
    await expect(link).toHaveAttribute('data-tone', 'warning');
  },
};

export const RefusedWithJob: Story = {
  name: 'Refusal with Open its job',
  args: { buildIssue: fn<BuildIssue>(() => Promise.resolve(HAS_JOB)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Build' });
    await userEvent.click(button);
    const alert = await canvas.findByRole('alert');
    await expect(alert).toHaveTextContent('Issue #60 already has a job');
    await expect(
      within(alert).getByRole('link', { name: 'Open its job' }),
    ).toHaveAttribute('href', '/jobs/31');
    await waitFor(() => expect(button).toHaveFocus());
  },
};

export const SameSize: Story = {
  name: 'Button and link of the same size',
  render: () => (
    <div style={{ display: 'grid', gap: 8, justifyItems: 'start' }}>
      {(['page', 'card'] as const).map((variant) =>
        [null, QUEUED_JOB, RUNNING_JOB, CANCELLING_JOB].map((job) => (
          <BuildHarness
            key={`${variant} ${String(job?.id)}`}
            buildIssue={fn<BuildIssue>()}
            job={job}
            buildable
            variant={variant}
          />
        )),
      )}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const sizes = (variant: string) =>
      [
        ...canvasElement.querySelectorAll<HTMLElement>(
          `.fd-build[data-variant='${variant}']`,
        ),
      ].map((item) => {
        const box = item.getBoundingClientRect();
        return `${String(box.width)}x${String(box.height)}`;
      });
    await expect(new Set(sizes('page')).size).toBe(1);
    await expect(new Set(sizes('card')).size).toBe(1);
  },
};
