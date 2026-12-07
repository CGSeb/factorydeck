import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { FeatureDetail } from '../features/types.ts';
import type { BuildIssue } from './build-api.ts';
import { QUEUED_JOB, RUNNING_JOB } from './build-fixtures.ts';
import {
  exportFeature,
  featureLoaderOf,
  featureResponse,
} from './feature-detail-fixtures.ts';
import type { LoadFeature } from './features-api.ts';
import { FeaturePage } from './FeaturePage.tsx';
import {
  NOW,
  bugLoader,
  entry,
  jobLinks,
  jobsValue,
  line,
} from './issue-job-fixtures.ts';
import { heldAfterFirst, storyGate } from './story-gate.ts';
import { idleFeature } from './without-sessions-fixtures.ts';

const meta = {
  title: 'FeaturePage/Jobs',
  component: FeaturePage,
  args: { loadFeature: featureLoaderOf(), now: NOW },
  decorators: [
    (Story, { parameters }) => {
      const at: unknown = parameters['entry'];
      return (
        <MemoryRouter
          initialEntries={[typeof at === 'string' ? at : entry('features', 52)]}
        >
          <Routes>
            <Route path="/features/:reference" element={<Story />} />
            <Route path="/bugs/:reference" element={<Story />} />
          </Routes>
        </MemoryRouter>
      );
    },
  ],
} satisfies Meta<typeof FeaturePage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function termsOf(canvasElement: HTMLElement): Promise<string[]> {
  await jobsValue(canvasElement);
  return [...canvasElement.querySelectorAll('.fd-summary-list dt')].map(
    (term) => term.textContent,
  );
}

export const NoJob: Story = {
  name: 'Issue with no job',
  play: async ({ canvasElement }) => {
    const value = await jobsValue(canvasElement);
    await expect(value).toHaveTextContent(/^None$/);
    await expect(await termsOf(canvasElement)).toEqual([
      'Assignees',
      'Pull request',
      'Checks',
      'Labels',
      'Blocked by',
      'Jobs',
      'Reworked',
      'Frictions',
    ]);
  },
};

const runningFeature: FeatureDetail = {
  ...idleFeature,
  job: RUNNING_JOB,
  jobs: [
    line({
      id: RUNNING_JOB.id,
      state: 'running',
      queuedAt: '2026-12-01T11:59:40.000Z',
      endedAt: null,
    }),
  ],
};

export const OneRunningJob: Story = {
  name: 'Issue with one running job',
  args: { loadFeature: featureLoaderOf([runningFeature]) },
  parameters: { entry: entry('features', 71) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const value = await jobsValue(canvasElement);
    await expect(jobLinks(value)).toEqual([
      ['Build · Running · just now', '/jobs/32'],
    ]);
    const badge = within(value).getByText('Running');
    await expect(badge).toHaveAttribute('data-tone', 'info');
    const time = value.querySelector('time');
    await expect(time).toHaveAttribute('datetime', '2026-12-01T11:59:40.000Z');
    await expect(time?.getAttribute('title')).toMatch(/\d/);
    await expect(
      canvas.getByRole('link', { name: 'Building' }),
    ).toHaveAttribute('href', '/jobs/32');
  },
};

const endedFeature: FeatureDetail = {
  ...exportFeature,
  jobs: [
    line({
      id: 44,
      kind: 'changes',
      pullRequest: 58,
      state: 'succeeded',
      queuedAt: '2026-12-01T11:30:00.000Z',
      endedAt: '2026-12-01T11:48:00.000Z',
    }),
    line({
      id: 43,
      kind: 'answer',
      state: 'failed',
      queuedAt: '2026-12-01T09:00:00.000Z',
      endedAt: '2026-12-01T11:05:00.000Z',
    }),
    line({
      id: 41,
      state: 'cancelled',
      queuedAt: '2026-11-20T09:00:00.000Z',
      endedAt: '2026-11-20T09:01:00.000Z',
    }),
  ],
};

export const SeveralEndedJobs: Story = {
  name: 'Issue with several ended jobs',
  args: { loadFeature: featureLoaderOf([endedFeature]) },
  play: async ({ canvasElement }) => {
    const value = await jobsValue(canvasElement);
    const links = jobLinks(value);
    await expect(links.map(([, href]) => href)).toEqual([
      '/jobs/44',
      '/jobs/43',
      '/jobs/41',
    ]);
    await expect(links[0]?.[0]).toBe('Changes on #58 · Finished · 12 min ago');
    await expect(links[1]?.[0]).toBe('Answer · Failed · 55 min ago');
    await expect(links[2]?.[0]).toMatch(/^Build · Cancelled · /);
    await expect(within(value).getByText('Failed')).toHaveAttribute(
      'data-tone',
      'danger',
    );
    await expect(within(value).getByText('Finished')).toHaveAttribute(
      'data-tone',
      'success',
    );
  },
};

const lostIssue: FeatureDetail = {
  ...exportFeature,
  number: 88,
  reference: '88',
  issue: { status: 'not-found' },
  kind: null,
  detail: null,
  roles: [],
  orchestration: null,
  sessions: [],
  threads: [],
  frictions: 0,
  allTime: { sessions: 0, lastAt: null },
  jobs: [
    line({
      id: 50,
      state: 'cancelled',
      queuedAt: '2026-12-01T11:40:00.000Z',
      endedAt: '2026-12-01T11:41:00.000Z',
    }),
  ],
};

export const NotFoundWithJob: Story = {
  name: 'Issue not found with a job',
  args: { loadFeature: featureLoaderOf([lostIssue]) },
  parameters: { entry: entry('features', 88) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const value = await jobsValue(canvasElement);
    await expect(jobLinks(value)).toEqual([
      ['Build · Cancelled · 19 min ago', '/jobs/50'],
    ]);
    await expect(canvas.queryByText('Issue not found.')).toBeNull();
    await expect(
      canvas.getByRole('heading', { name: '#88 (not found)' }),
    ).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Build' })).toBeNull();
  },
};

export const BugOlderVersion: Story = {
  name: 'Bug page of an older version',
  args: { loadFeature: bugLoader(), kind: 'bug' },
  parameters: { entry: entry('bugs', 76, '&version=1') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Version 1 of 3');
    const value = await jobsValue(canvasElement);
    await expect(jobLinks(value).map(([, href]) => href)).toEqual(['/jobs/60']);
    await expect(value).toHaveTextContent(/^Fix · Failed · /);
    await userEvent.click(canvas.getByRole('button', { name: 'Next version' }));
    await canvas.findByText('Version 2 of 3');
    await waitFor(async () => {
      await expect(await jobsValue(canvasElement)).toHaveTextContent(/^None$/);
    });
  },
};

const gate = storyGate();

const buildOnce = fn<BuildIssue>(() =>
  Promise.resolve({ status: 'queued', job: QUEUED_JOB }),
);

const queuedFeature: FeatureDetail = {
  ...idleFeature,
  job: QUEUED_JOB,
  jobs: [
    line({
      id: QUEUED_JOB.id,
      state: 'queued',
      queuedAt: '2026-12-01T11:59:50.000Z',
      endedAt: null,
    }),
    line({ id: 30, state: 'failed' }),
  ],
};

const loadAfterBuild = fn<LoadFeature>(
  heldAfterFirst(gate, () =>
    featureResponse(
      buildOnce.mock.calls.length > 0
        ? queuedFeature
        : { ...idleFeature, jobs: [line({ id: 30, state: 'failed' })] },
    ),
  ),
);

export const NewJobAfterBuild: Story = {
  name: 'New job on top after Build',
  args: { buildIssue: buildOnce, loadFeature: loadAfterBuild },
  parameters: { entry: entry('features', 71) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const value = await jobsValue(canvasElement);
    await expect(jobLinks(value).map(([, href]) => href)).toEqual(['/jobs/30']);
    await userEvent.click(await canvas.findByRole('button', { name: 'Build' }));
    await canvas.findByRole('link', { name: 'Queued' });
    await waitFor(() => expect(loadAfterBuild).toHaveBeenCalledTimes(2));
    await expect(jobLinks(await jobsValue(canvasElement))).toEqual([
      [expect.stringMatching(/^Build · Failed · /), '/jobs/30'],
    ]);
    gate.open();
    await waitFor(async () => {
      await expect(
        jobLinks(await jobsValue(canvasElement)).map(([, href]) => href),
      ).toEqual(['/jobs/31', '/jobs/30']);
    });
    await expect(jobLinks(await jobsValue(canvasElement))[0]?.[0]).toBe(
      'Build · Queued · just now',
    );
  },
};
