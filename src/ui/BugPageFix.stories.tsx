import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { FeatureDetail } from '../features/types.ts';
import { issueBuilder } from './build-api.ts';
import { FIXING_JOB, sentBody } from './build-fixtures.ts';
import { featureResponse } from './feature-detail-fixtures.ts';
import { APP } from './feature-fixtures.ts';
import type { LoadFeature } from './features-api.ts';
import { FeaturePage } from './FeaturePage.tsx';
import { job } from './jobs-fixtures.ts';
import { idleFeature } from './without-sessions-fixtures.ts';

const readyBug: FeatureDetail = { ...idleFeature, kind: 'bug' };

const reopenedBug: FeatureDetail[] = [
  {
    ...readyBug,
    version: {
      number: 1,
      count: 2,
      startedAt: '2026-11-10T09:00:00.000Z',
      endedAt: '2026-11-12T09:00:00.000Z',
      reopenedAt: '2026-11-14T09:00:00.000Z',
    },
  },
  {
    ...readyBug,
    version: {
      number: 2,
      count: 2,
      startedAt: '2026-11-14T09:00:00.000Z',
      endedAt: null,
      reopenedAt: null,
    },
  },
];

function bugLoader(
  versions: readonly FeatureDetail[],
  extra: Partial<FeatureDetail> = {},
): LoadFeature {
  return (_key, _filters, version) => {
    const found = versions[(version ?? versions.length) - 1] ?? readyBug;
    return Promise.resolve(featureResponse({ ...found, ...extra }));
  };
}

const QUEUED_FIX = job(140, {
  issue: { number: 71, reference: '71', title: 'Import button' },
  project: APP,
  kind: 'fix',
  issueKind: 'bug',
});

const postJobs = fn<typeof fetch>(() =>
  Promise.resolve(new Response(JSON.stringify(QUEUED_FIX), { status: 201 })),
);

const loadAfterFix: LoadFeature = (key, filters, version) =>
  bugLoader(
    [readyBug],
    postJobs.mock.calls.length > 0
      ? {
          job: {
            id: QUEUED_FIX.id,
            state: 'queued',
            cancelRequested: false,
            kind: 'fix',
            pausedUntil: null,
          },
        }
      : {},
  )(key, filters, version);

const PAGE = `/bugs/71?project=${encodeURIComponent(APP)}&period=all`;

const meta = {
  title: 'BugPage/Fix',
  component: FeaturePage,
  args: {
    kind: 'bug',
    loadFeature: bugLoader([readyBug]),
    buildIssue: issueBuilder(postJobs),
  },
  parameters: { entry: PAGE },
  render: (args, { parameters }) => {
    const entry: unknown = parameters['entry'];
    return (
      <MemoryRouter initialEntries={[typeof entry === 'string' ? entry : PAGE]}>
        <Routes>
          <Route path="/bugs/:reference" element={<FeaturePage {...args} />} />
        </Routes>
      </MemoryRouter>
    );
  },
} satisfies Meta<typeof FeaturePage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const FixButton: Story = {
  name: 'Fix button on a ready bug',
  args: { loadFeature: loadAfterFix },
  beforeEach: () => {
    postJobs.mockClear();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole('button', { name: 'Fix' });
    await expect(button.previousElementSibling).toHaveTextContent('Ready');
    await expect(canvas.queryByRole('button', { name: 'Build' })).toBeNull();
    await userEvent.click(button);
    await waitFor(() => expect(postJobs).toHaveBeenCalledTimes(1));
    const [url, init] = postJobs.mock.calls[0] ?? [];
    await expect(url).toBe('/api/jobs');
    await expect(init?.method).toBe('POST');
    await expect(sentBody(init)).toEqual({
      project: APP,
      issue: '71',
    });
    const link = await canvas.findByRole('link', { name: 'Queued' });
    await expect(link).toHaveAttribute('href', '/jobs/140');
    await waitFor(() => expect(link).toHaveFocus());
  },
};

export const Fixing: Story = {
  name: 'Bug with a running fix job',
  args: { loadFeature: bugLoader([readyBug], { job: FIXING_JOB }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: 'Fixing' });
    await expect(link).toHaveAttribute('href', '/jobs/34');
    await expect(link).toHaveAttribute('data-tone', 'info');
    await expect(canvas.queryByRole('button', { name: 'Fix' })).toBeNull();
  },
};

export const LatestVersion: Story = {
  name: 'Fix button on the latest version',
  args: { loadFeature: bugLoader(reopenedBug) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: 'Fix' }),
    ).toBeVisible();
  },
};

export const OlderVersion: Story = {
  name: 'Older version without the Fix button',
  args: { loadFeature: bugLoader(reopenedBug) },
  parameters: { entry: `${PAGE}&version=1` },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1 });
    await expect(
      canvas.getByText('Ready', { selector: '.fd-issue-meta > span' }),
    ).toBeVisible();
    await expect(
      canvasElement.querySelector('[aria-current="step"]'),
    ).toHaveTextContent(/^Ready/);
    await expect(canvas.queryByRole('button', { name: 'Fix' })).toBeNull();
  },
};

export const OlderVersionWithJob: Story = {
  name: 'Older version without the job link',
  args: { loadFeature: bugLoader(reopenedBug, { job: FIXING_JOB }) },
  parameters: { entry: `${PAGE}&version=1` },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1 });
    await expect(canvas.queryByRole('link', { name: 'Fixing' })).toBeNull();
    await expect(canvas.queryByRole('button', { name: 'Fix' })).toBeNull();
  },
};
