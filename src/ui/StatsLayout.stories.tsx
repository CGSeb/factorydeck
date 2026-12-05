import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { flowLoaderOf } from './flow-fixtures.ts';
import { skillsLoader, someSkills } from './skill-fixtures.ts';
import type { SkillListResponse } from '../skills/types.ts';
import { SkillsPage } from './SkillsPage.tsx';
import { bugStatsLoaderOf } from './stats-bug-fixtures.ts';
import { autonomyLoaderOf, qualityLoaderOf } from './stats-fixtures.ts';
import { StatsLayout } from './StatsLayout.tsx';
import { StatsPage } from './StatsPage.tsx';

function Location(): ReactElement {
  const { pathname, search } = useLocation();
  return <output aria-label="Address">{`${pathname}${search}`}</output>;
}

const meta = {
  title: 'StatsPage/Views',
  component: StatsLayout,
  decorators: [
    (Story, { parameters }) => (
      <MemoryRouter
        initialEntries={[
          typeof parameters['entry'] === 'string'
            ? parameters['entry']
            : '/stats?period=30d',
        ]}
      >
        <Routes>
          <Route
            path="/stats"
            element={
              <>
                <Story />
                <Location />
              </>
            }
          >
            <Route
              index
              element={
                <StatsPage
                  loadAutonomy={autonomyLoaderOf()}
                  loadQuality={qualityLoaderOf()}
                  loadFlow={flowLoaderOf()}
                  loadBugStats={bugStatsLoaderOf()}
                />
              }
            />
            <Route
              path="skills"
              element={
                <SkillsPage
                  loadSkills={
                    parameters['skillsNeverLoad'] === true
                      ? () => new Promise<SkillListResponse>(() => undefined)
                      : skillsLoader(someSkills)
                  }
                />
              }
            />
          </Route>
        </Routes>
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof StatsLayout>;

export default meta;

type Story = StoryObj<typeof meta>;

const SCOPED = '/stats?project=%2Fhome%2Fdev%2Fexample-app&kind=bug&period=7d';

function views(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('navigation', { name: 'Stats views' });
}

function viewLink(canvasElement: HTMLElement, name: string): HTMLElement {
  return within(views(canvasElement)).getByRole('link', { name });
}

function address(canvasElement: HTMLElement): string {
  return (
    within(canvasElement).getByRole('status', { name: 'Address' })
      .textContent ?? ''
  );
}

export const Delivery: Story = {
  name: 'Delivery view',
  parameters: { entry: SCOPED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', {
      name: 'Merged without a person, by week',
    });
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Stats' }),
    ).toBeVisible();
    const nav = within(views(canvasElement));
    await expect(
      nav.getAllByRole('link').map((link) => link.textContent),
    ).toEqual(['Delivery', 'Skills', 'Jobs']);
    await expect(nav.getByRole('link', { name: 'Delivery' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(nav.getByRole('link', { name: 'Skills' })).not.toHaveAttribute(
      'aria-current',
    );
    await expect(nav.getByRole('link', { name: 'Delivery' })).toHaveAttribute(
      'href',
      '/stats?period=7d&project=%2Fhome%2Fdev%2Fexample-app',
    );
    await expect(nav.getByRole('link', { name: 'Skills' })).toHaveAttribute(
      'href',
      '/stats/skills?period=7d&project=%2Fhome%2Fdev%2Fexample-app',
    );
    await expect(nav.getByRole('link', { name: 'Jobs' })).toHaveAttribute(
      'href',
      '/stats/jobs?period=7d&project=%2Fhome%2Fdev%2Fexample-app',
    );
  },
};

export const Skills: Story = {
  name: 'Skills view',
  parameters: { entry: '/stats/skills?period=all&kind=bug' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Skills' });
    await expect(
      canvas.getByText(
        '3 skills launched 7 times · 3.0M tokens in skill sessions',
      ),
    ).toBeVisible();
    await expect(viewLink(canvasElement, 'Skills')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(canvas.queryByRole('group', { name: 'Kind' })).toBeNull();
    await expect(
      canvas.queryByRole('heading', { name: 'Autonomy' }),
    ).toBeNull();
  },
};

export const KeyboardKeepsFocus: Story = {
  name: 'Switching views with the keyboard keeps the focus on the link',
  parameters: { entry: SCOPED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', {
      name: 'Merged without a person, by week',
    });
    const skills = viewLink(canvasElement, 'Skills');
    const delivery = viewLink(canvasElement, 'Delivery');
    const header = canvasElement.querySelector('.fd-page-header');
    skills.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('table', { name: 'Skills' });
    await expect(address(canvasElement)).toBe(
      '/stats/skills?period=7d&project=%2Fhome%2Fdev%2Fexample-app',
    );
    await expect(skills).toHaveFocus();
    await expect(skills).toHaveAttribute('aria-current', 'page');
    await expect(canvasElement.querySelector('.fd-page-header')).toBe(header);
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect(delivery).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', {
      name: 'Merged without a person, by week',
    });
    await expect(address(canvasElement)).toBe(
      '/stats?period=7d&project=%2Fhome%2Fdev%2Fexample-app',
    );
    await expect(delivery).toHaveFocus();
    await expect(delivery).toHaveAttribute('aria-current', 'page');
  },
};

export const PeriodOnSkills: Story = {
  name: 'A period change on Skills keeps the view',
  parameters: { entry: '/stats/skills?period=all&kind=bug' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Skills' });
    await userEvent.click(canvas.getByRole('button', { name: 'Last 30 days' }));
    await waitFor(() =>
      expect(address(canvasElement)).toBe('/stats/skills?period=30d'),
    );
    await expect(viewLink(canvasElement, 'Delivery')).toHaveAttribute(
      'href',
      '/stats?period=30d',
    );
  },
};

export const SummaryStaysWhileLoading: Story = {
  name: 'The summary line stays while the next view loads',
  parameters: { entry: '/stats?period=30d', skillsNeverLoad: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', {
      name: 'Merged without a person, by week',
    });
    const summary = canvasElement.querySelector('.fd-page-summary');
    const text = summary?.textContent ?? '';
    await expect(text).not.toBe('');
    await userEvent.click(viewLink(canvasElement, 'Skills'));
    await waitFor(() =>
      expect(address(canvasElement)).toBe('/stats/skills?period=30d'),
    );
    await expect(canvasElement.querySelector('.fd-page-summary')).toBe(summary);
    await expect(summary).toHaveTextContent(text);
  },
};
