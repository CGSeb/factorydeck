import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import { FeaturePage } from './FeaturePage.tsx';
import { expectNoTokens } from './issue-page-checks.ts';
import { withoutSessionsLoader } from './without-sessions-fixtures.ts';

const STORY_NOW = new Date('2026-12-01T12:00:00.000Z');

const meta = {
  title: 'FeaturePage/Without sessions',
  component: FeaturePage,
  args: { loadFeature: withoutSessionsLoader(), now: STORY_NOW },
  decorators: [
    (Story, { parameters }) => (
      <MemoryRouter initialEntries={[String(parameters['entry'])]}>
        <Routes>
          <Route path="/features/:reference" element={<Story />} />
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof FeaturePage>;

export default meta;

type Story = StoryObj<typeof meta>;

function stepTitles(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('.fd-timeline-title')].map(
    (title) => title.textContent,
  );
}

export const NoSessionYet: Story = {
  parameters: {
    entry: '/features/72?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'CSV import (#72)' });
    const meta = canvasElement.querySelector('.fd-issue-meta');
    await expect(meta).toHaveTextContent(/^ReadyNo session yet$/);
    await expect(canvas.getByText('No session yet.')).toBeVisible();
    await expect(canvasElement.querySelector('.fd-timeline')).toBeNull();
    await expectNoTokens(canvasElement);
  },
};

export const NoSessionYetWithMilestones: Story = {
  name: 'No session yet, with milestones and a share',
  parameters: {
    entry: '/features/73?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Dark mode (#73)' });
    await expect(
      canvasElement.querySelector('.fd-issue-meta'),
    ).toHaveTextContent(/^ReadyNo session yet$/);
    await expect(canvas.getByText('No session yet.')).toBeVisible();
    await expect(canvas.getByText('Needs spec')).toBeVisible();
    await expect(stepTitles(canvasElement)).toEqual(['Orchestration']);
  },
};

export const SessionsOutsideThePeriod: Story = {
  name: 'Sessions outside the period',
  parameters: {
    entry: '/features/71?project=%2Fhome%2Fdev%2Fexample-app&period=7d',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Import button (#71)' });
    await expect(
      canvas.getByText('Ready', { selector: '.fd-issue-meta > span' }),
    ).toBeVisible();
    await expect(
      canvas.getByText(
        'No activity in this period · 2 sessions, last on 22 Nov',
      ),
    ).toBeVisible();
    await expect(canvas.getByText('No activity in this period.')).toBeVisible();
    await expectNoTokens(canvasElement);
    await expect(canvas.getByText('spec, agent:ready')).toBeVisible();
  },
};
