import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, fn, mocked, userEvent, waitFor, within } from 'storybook/test';
import type { FeatureDetail } from '../features/types.ts';
import { versionedBugLoader } from './bug-detail-fixtures.ts';
import { issueBuilder } from './build-api.ts';
import { featureResponse } from './feature-detail-fixtures.ts';
import { APP } from './feature-fixtures.ts';
import type { LoadFeature } from './features-api.ts';
import { FeaturePage } from './FeaturePage.tsx';
import { job } from './jobs-fixtures.ts';
import { type StoryGate, heldAfterFirst, storyGate } from './story-gate.ts';
import { idleFeature } from './without-sessions-fixtures.ts';

const NOW = new Date('2026-11-20T09:00:00.000Z');

const VERSIONED = `/bugs/76?project=${encodeURIComponent(APP)}&period=all`;

function heldVersions(gate: StoryGate): LoadFeature {
  const answer = versionedBugLoader();
  const held = heldAfterFirst(
    gate,
    (_call, ...args: Parameters<LoadFeature>) => args,
  );
  return fn<LoadFeature>(async (...args) => answer(...(await held(...args))));
}

const meta = {
  title: 'BugPage/Reload',
  component: FeaturePage,
  args: { loadFeature: versionedBugLoader(), kind: 'bug', now: NOW },
  parameters: { entry: VERSIONED },
  render: (args, { parameters }) => {
    const entry: unknown = parameters['entry'];
    return (
      <MemoryRouter
        initialEntries={[typeof entry === 'string' ? entry : VERSIONED]}
      >
        <Routes>
          <Route path="/bugs/:reference" element={<FeaturePage {...args} />} />
        </Routes>
      </MemoryRouter>
    );
  },
} satisfies Meta<typeof FeaturePage>;

export default meta;

type Story = StoryObj<typeof meta>;

function header(canvasElement: HTMLElement): HTMLElement {
  const found = canvasElement.querySelector<HTMLElement>('.fd-page-header');
  if (found === null) throw new Error('No header card');
  return found;
}

function reloadLine(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-page-header .fd-reload-line');
}

function veiled(canvasElement: HTMLElement): boolean {
  return (
    canvasElement
      .querySelector('.fd-issue-content')
      ?.getAttribute('aria-busy') === 'true'
  );
}

function versionBar(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('navigation', { name: 'Versions' });
}

async function loaded(canvasElement: HTMLElement): Promise<HTMLElement> {
  return within(canvasElement).findByRole('heading', {
    name: 'Totals double after import (#76)',
  });
}

export const StepperInTheHeader: Story = {
  name: 'Stepper inside the header card, under the title row',
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const bar = versionBar(canvasElement);
    await expect(header(canvasElement)).toContainElement(bar);
    const row = header(canvasElement).querySelector('.fd-page-header-row');
    await expect(
      row !== null &&
        (row.compareDocumentPosition(bar) &
          Node.DOCUMENT_POSITION_FOLLOWING) !==
          0,
    ).toBe(true);
    const next = within(bar).getByRole('button', { name: 'Next version' });
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(next).not.toHaveAttribute('disabled');
    await expect(next).not.toHaveAttribute('inert');
  },
};

const versionGate = storyGate();

export const VersionLoading: Story = {
  name: 'While a version loads: line and veil, header and stepper in place',
  args: { loadFeature: heldVersions(versionGate) },
  play: async ({ canvasElement }) => {
    const title = await loaded(canvasElement);
    const card = header(canvasElement);
    const bar = versionBar(canvasElement);
    const timeline = canvasElement.querySelector('.fd-timeline');
    await expect(timeline).not.toBeNull();
    await expect(reloadLine(canvasElement)).toBeNull();
    await userEvent.click(
      within(bar).getByRole('button', { name: 'Previous version' }),
    );
    await expect(bar).toHaveTextContent('Version 2 of 3');
    await expect(reloadLine(canvasElement)).not.toBeNull();
    await expect(veiled(canvasElement)).toBe(true);
    await expect(header(canvasElement)).toBe(card);
    await expect(versionBar(canvasElement)).toBe(bar);
    await expect(await loaded(canvasElement)).toBe(title);
    versionGate.open();
    await waitFor(() => expect(reloadLine(canvasElement)).toBeNull());
    await expect(veiled(canvasElement)).toBe(false);
    await expect(header(canvasElement)).toBe(card);
    await expect(canvasElement.querySelector('.fd-timeline')).toBe(timeline);
    await expect(
      timeline?.querySelectorAll('.fd-rise, .fd-fade, .fd-grow, .fd-answer'),
    ).toHaveLength(0);
  },
};

const periodGate = storyGate();

export const PeriodLoading: Story = {
  name: 'A period change shows the line and the veil',
  args: { loadFeature: heldVersions(periodGate) },
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Last 7 days' }),
    );
    await expect(reloadLine(canvasElement)).not.toBeNull();
    await expect(veiled(canvasElement)).toBe(true);
    periodGate.open();
    await waitFor(() => expect(reloadLine(canvasElement)).toBeNull());
  },
};

const readyBug: FeatureDetail = { ...idleFeature, kind: 'bug' };

const QUEUED_FIX = job(150, {
  issue: { number: 71, reference: '71', title: 'Import button' },
  project: APP,
  kind: 'fix',
  issueKind: 'bug',
});

const postJobs = fn<typeof fetch>(() =>
  Promise.resolve(new Response(JSON.stringify(QUEUED_FIX), { status: 201 })),
);

const actionGate = storyGate();

const loadAfterAction = fn<LoadFeature>(
  heldAfterFirst(actionGate, () =>
    featureResponse(
      postJobs.mock.calls.length > 0
        ? {
            ...readyBug,
            job: {
              id: QUEUED_FIX.id,
              state: 'queued',
              cancelRequested: false,
              kind: 'fix',
              pausedUntil: null,
            },
          }
        : readyBug,
    ),
  ),
);

export const ActionReload: Story = {
  name: 'A reload after Fix shows no line and no veil',
  args: { loadFeature: loadAfterAction, buildIssue: issueBuilder(postJobs) },
  parameters: {
    entry: `/bugs/71?project=${encodeURIComponent(APP)}&period=all`,
  },
  beforeEach: () => {
    postJobs.mockClear();
    mocked(loadAfterAction).mockClear();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Fix' }));
    await waitFor(() =>
      expect(mocked(loadAfterAction).mock.calls.length).toBeGreaterThan(1),
    );
    await expect(reloadLine(canvasElement)).toBeNull();
    await expect(veiled(canvasElement)).toBe(false);
    actionGate.open();
    await canvas.findByRole('link', { name: 'Queued' });
  },
};
