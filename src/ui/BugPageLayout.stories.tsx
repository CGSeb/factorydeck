import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, fn, within } from 'storybook/test';
import { versionedBugLoader } from './bug-detail-fixtures.ts';
import { APP } from './feature-fixtures.ts';
import { FeaturePage } from './FeaturePage.tsx';
import type { LoadFeature } from './features-api.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { afterRefreshes } from './story-gate.ts';

const NOW = new Date('2026-11-20T09:00:00.000Z');

const meta = {
  title: 'BugPage/Layout',
  component: FeaturePage,
  args: { loadFeature: versionedBugLoader(), kind: 'bug', now: NOW },
  decorators: [
    (Story) => (
      <MemoryRouter
        initialEntries={[
          `/bugs/76?project=${encodeURIComponent(APP)}&period=all`,
        ]}
      >
        <Routes>
          <Route path="/bugs/:reference" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof FeaturePage>;

export default meta;

type Story = StoryObj<typeof meta>;

function versionBar(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('navigation', { name: 'Versions' });
}

export const VersionBarThenStrip: Story = {
  name: 'Version bar, then the strip; fix and version blocks first',
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', {
      name: 'Totals double after import (#76)',
    });
    const header = canvasElement.querySelector('.fd-page-header');
    const strip = within(canvasElement).getByRole('list', {
      name: 'Stage of the issue',
    });
    await expect(strip.closest('.fd-page-header')).toBe(header);
    await expect(
      versionBar(canvasElement).compareDocumentPosition(strip) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await expect(
      strip.querySelector('[aria-current="step"]'),
    ).toHaveTextContent(/^Workingsince /);
    const aside = canvasElement.querySelector('.fd-split > .fd-aside');
    const blocks = [
      ...(aside?.querySelectorAll('.fd-aside > .fd-aside > *') ?? []),
    ];
    await expect(blocks.map((block) => block.className)).toEqual([
      'fd-fix',
      'fd-version',
      'fd-summary-tiles',
      'fd-summary-split',
      'fd-summary-list',
    ]);
  },
};

export const NotFoundCard: Story = {
  name: 'Issue not found, in a header card',
  args: {
    loadFeature: () =>
      Promise.resolve({ status: 'not-found', refreshSeconds: 3600 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const text = await canvas.findByText('Issue not found.');
    await expect(text.closest('.fd-issue-message')).not.toBeNull();
    await expect(canvas.getByRole('link', { name: '← Bugs' })).toBeVisible();
  },
};

export const UnreachableCard: Story = {
  name: 'Database unreachable, in a header card',
  args: {
    loadFeature: () =>
      Promise.resolve({ status: 'unreachable', refreshSeconds: 3600 }),
  },
  play: async ({ canvasElement }) => {
    const text = await within(canvasElement).findByText(UNREACHABLE_MESSAGE);
    await expect(text.closest('.fd-issue-message')).not.toBeNull();
  },
};

export const FirstLoadSkeleton: Story = {
  name: 'First load skeleton',
  args: { loadFeature: () => new Promise(() => undefined) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: '← Bugs' })).toBeVisible();
    await expect(
      canvas.queryByRole('navigation', { name: 'Versions' }),
    ).toBeNull();
    await expect(
      canvasElement.querySelectorAll('.fd-timeline-skeleton-step'),
    ).toHaveLength(4);
  },
};

export const InvalidVersionSkeleton: Story = {
  name: 'Invalid version answer shows the skeleton',
  args: {
    loadFeature: fn<LoadFeature>(() =>
      Promise.resolve({
        status: 'invalid-version',
        error: 'Expected a version',
        refreshSeconds: 0.02,
      }),
    ),
  },
  play: async ({ args, canvasElement }) => {
    await afterRefreshes([args.loadFeature], 2);
    await expect(
      canvasElement.querySelectorAll('.fd-timeline-skeleton-step'),
    ).toHaveLength(4);
    await expect(within(canvasElement).queryByText('Loading…')).toBeNull();
  },
};
