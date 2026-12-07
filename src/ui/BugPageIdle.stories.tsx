import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import { APP } from './feature-fixtures.ts';
import { FeaturePage } from './FeaturePage.tsx';
import { expectNoTokens } from './issue-page-checks.ts';
import { withoutSessionsLoader } from './without-sessions-fixtures.ts';

const NOW = new Date('2026-11-20T09:00:00.000Z');

function bugEntry(number: number, query = ''): string {
  return `/bugs/${String(number)}?project=${encodeURIComponent(APP)}&period=7d${query}`;
}

const meta = {
  title: 'BugPage/Without sessions',
  component: FeaturePage,
  args: { loadFeature: withoutSessionsLoader(), kind: 'bug', now: NOW },
  parameters: { entry: bugEntry(77) },
  render: (args, { parameters }) => {
    const entry: unknown = parameters['entry'];
    return (
      <MemoryRouter
        initialEntries={[typeof entry === 'string' ? entry : bugEntry(77)]}
      >
        <Routes>
          <Route
            path="/bugs/:reference"
            element={
              <FeaturePage
                loadFeature={args.loadFeature}
                kind="bug"
                now={args.now}
              />
            }
          />
        </Routes>
      </MemoryRouter>
    );
  },
} satisfies Meta<typeof FeaturePage>;

export default meta;

type Story = StoryObj<typeof meta>;

function issueMeta(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-issue-meta');
}

function timelineItems(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('.fd-timeline > li')].map(
    (item) =>
      item.querySelector('.fd-timeline-milestone-title, .fd-timeline-title')
        ?.textContent ?? '',
  );
}

export const NoSessionYet: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', {
      name: 'Crash on an empty file (#77)',
    });
    await expect(issueMeta(canvasElement)).toHaveTextContent(
      /^ReadyNo session yet$/,
    );
    await expect(canvas.getByText('No session yet.')).toBeVisible();
    await expect(canvasElement.querySelector('.fd-timeline')).toBeNull();
    await expectNoTokens(canvasElement);
    await expect(canvas.getByText('bug, agent:ready')).toBeVisible();
  },
};

export const NoSessionYetWithMilestones: Story = {
  name: 'No session yet, with milestones',
  parameters: { entry: bugEntry(78) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Focus lost after save (#78)' });
    await expect(issueMeta(canvasElement)).toHaveTextContent(
      /^ReadyNo session yet$/,
    );
    await expect(canvas.getByText('No session yet.')).toBeVisible();
    await expect(timelineItems(canvasElement)).toEqual([
      'Reopened',
      'Needs spec',
    ]);
  },
};

export const SessionsInAnotherVersion: Story = {
  name: 'Sessions outside the version shown',
  parameters: { entry: bugEntry(79, '&version=1') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', {
      name: 'Wrong total after a refund (#79)',
    });
    await expect(
      canvas.getByText(
        'No activity in this version · 2 sessions, last on 15 Nov',
      ),
    ).toBeVisible();
    await expect(
      canvas.getByText('No activity in this version.'),
    ).toBeVisible();
    await expectNoTokens(canvasElement);
  },
};

export const VersionWithNoCall: Story = {
  name: 'Latest version with no call',
  parameters: { entry: bugEntry(79) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', {
      name: 'Wrong total after a refund (#79)',
    });
    await expect(
      canvas.getByText(
        'No activity in this version · 2 sessions, last on 15 Nov',
      ),
    ).toBeVisible();
    await expect(canvas.queryByText('No activity in this version.')).toBeNull();
    await expect(timelineItems(canvasElement)).toEqual(['Reopened']);
  },
};
