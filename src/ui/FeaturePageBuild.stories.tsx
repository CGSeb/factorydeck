import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { BuildIssue } from './build-api.ts';
import { CANCELLING_JOB, HAS_JOB, QUEUED_JOB } from './build-fixtures.ts';
import { featureLoaderOf, featureResponse } from './feature-detail-fixtures.ts';
import type { LoadFeature } from './features-api.ts';
import { FeaturePage } from './FeaturePage.tsx';
import { idleFeature } from './without-sessions-fixtures.ts';

const meta = {
  title: 'FeaturePage/Build',
  component: FeaturePage,
  args: {
    loadFeature: featureLoaderOf([idleFeature]),
    buildIssue: fn<BuildIssue>(() =>
      Promise.resolve({ status: 'queued', job: QUEUED_JOB }),
    ),
  },
  decorators: [
    (Story) => (
      <MemoryRouter
        initialEntries={[
          '/features/71?project=%2Fhome%2Fdev%2Fexample-app&period=all',
        ]}
      >
        <Routes>
          <Route path="/features/:reference" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof FeaturePage>;

export default meta;

type Story = StoryObj<typeof meta>;

const buildOnce = fn<BuildIssue>(() =>
  Promise.resolve({ status: 'queued', job: QUEUED_JOB }),
);

const loadAfterBuild = fn<LoadFeature>(() =>
  Promise.resolve(
    featureResponse(
      buildOnce.mock.calls.length > 0
        ? { ...idleFeature, job: QUEUED_JOB }
        : idleFeature,
    ),
  ),
);

export const BuildButton: Story = {
  name: 'Build button on the issue page',
  args: { buildIssue: buildOnce, loadFeature: loadAfterBuild },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole('button', { name: 'Build' });
    const badge = button.previousElementSibling;
    await expect(badge).toHaveTextContent('Ready');
    await userEvent.click(button);
    await expect(args.buildIssue).toHaveBeenCalledWith({
      project: idleFeature.project,
      reference: '71',
    });
    const link = await canvas.findByRole('link', { name: 'Queued' });
    await expect(link).toHaveAttribute('href', '/jobs/31');
    await waitFor(() => expect(link).toHaveFocus());
    await waitFor(() => expect(args.loadFeature).toHaveBeenCalledTimes(2));
    await expect(canvas.getByRole('link', { name: 'Queued' })).toBe(link);
  },
};

export const CancellingJob: Story = {
  name: 'Issue with a cancelling job',
  args: {
    loadFeature: featureLoaderOf([{ ...idleFeature, job: CANCELLING_JOB }]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('link', { name: 'Cancelling…' }),
    ).toHaveAttribute('href', '/jobs/33');
    await expect(canvas.queryByRole('button', { name: 'Build' })).toBeNull();
  },
};

export const Refused: Story = {
  name: 'Refusal with Open its job',
  args: { buildIssue: fn<BuildIssue>(() => Promise.resolve(HAS_JOB)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole('button', { name: 'Build' });
    await userEvent.click(button);
    const alert = await canvas.findByRole('alert');
    await expect(alert).toHaveTextContent('Issue #60 already has a job');
    await expect(alert.previousElementSibling).toBe(button);
    await expect(
      within(alert).getByRole('link', { name: 'Open its job' }),
    ).toHaveAttribute('href', '/jobs/31');
    await waitFor(() => expect(button).toHaveFocus());
  },
};
