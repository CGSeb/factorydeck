import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, userEvent, within } from 'storybook/test';
import { StatsViews } from './StatsViews.tsx';

const meta = {
  component: StatsViews,
  decorators: [
    (Story, { parameters }) => (
      <MemoryRouter
        initialEntries={[
          typeof parameters['entry'] === 'string'
            ? parameters['entry']
            : '/stats',
        ]}
      >
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof StatsViews>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DeliveryCurrent: Story = {
  name: 'Delivery current, with a period and a project',
  parameters: {
    entry: '/stats?project=%2Fhome%2Fdev%2Fexample-app&kind=bug&period=7d',
  },
  play: async ({ canvasElement }) => {
    const nav = within(
      within(canvasElement).getByRole('navigation', { name: 'Stats views' }),
    );
    const delivery = nav.getByRole('link', { name: 'Delivery' });
    const skills = nav.getByRole('link', { name: 'Skills' });
    await expect(delivery).toHaveAttribute('aria-current', 'page');
    await expect(skills).not.toHaveAttribute('aria-current');
    await expect(delivery).toHaveAttribute(
      'href',
      '/stats?period=7d&project=%2Fhome%2Fdev%2Fexample-app',
    );
    await expect(skills).toHaveAttribute(
      'href',
      '/stats/skills?period=7d&project=%2Fhome%2Fdev%2Fexample-app',
    );
  },
};

export const SkillsCurrent: Story = {
  name: 'Skills current, without parameters',
  parameters: { entry: '/stats/skills?period=year&project=' },
  play: async ({ canvasElement }) => {
    const nav = within(
      within(canvasElement).getByRole('navigation', { name: 'Stats views' }),
    );
    const skills = nav.getByRole('link', { name: 'Skills' });
    await expect(skills).toHaveAttribute('aria-current', 'page');
    await expect(skills).toHaveAttribute('href', '/stats/skills');
    await expect(nav.getByRole('link', { name: 'Delivery' })).toHaveAttribute(
      'href',
      '/stats',
    );
  },
};

export const JobsCurrent: Story = {
  name: 'Jobs current, with a period',
  parameters: { entry: '/stats/jobs?period=30d&kind=bug' },
  play: async ({ canvasElement }) => {
    const nav = within(
      within(canvasElement).getByRole('navigation', { name: 'Stats views' }),
    );
    await expect(
      nav.getAllByRole('link').map((link) => link.textContent),
    ).toEqual(['Delivery', 'Skills', 'Jobs']);
    const jobs = nav.getByRole('link', { name: 'Jobs' });
    await expect(jobs).toHaveAttribute('aria-current', 'page');
    await expect(jobs).toHaveAttribute('href', '/stats/jobs?period=30d');
    await expect(nav.getByRole('link', { name: 'Skills' })).not.toHaveAttribute(
      'aria-current',
    );
  },
};

function thumb(canvasElement: HTMLElement): HTMLElement | null {
  return canvasElement.querySelector<HTMLElement>('.fd-switch-thumb');
}

function thumbIndex(canvasElement: HTMLElement): string | undefined {
  return canvasElement
    .querySelector<HTMLElement>('.fd-switch-track')
    ?.style.getPropertyValue('--fd-switch-index');
}

export const MovingToSkills: Story = {
  play: async ({ canvasElement }) => {
    await expect(thumbIndex(canvasElement)).toBe('0');
    const skills = within(canvasElement).getByRole('link', { name: 'Skills' });
    await userEvent.click(skills);
    await expect(skills).toHaveAttribute('aria-current', 'page');
    await expect(thumbIndex(canvasElement)).toBe('1');
  },
};

export const NoViewOnASkillPage: Story = {
  parameters: { entry: '/stats/skills/build-feature' },
  play: async ({ canvasElement }) => {
    await expect(thumb(canvasElement)).toHaveAttribute('data-shown', 'false');
  },
};

export const Overflowing: Story = {
  parameters: { entry: '/stats/jobs' },
  decorators: [
    (Story) => (
      <div style={{ width: 160 }}>
        <Story />
      </div>
    ),
  ],
};

export const Dark: Story = {
  parameters: { entry: '/stats/skills' },
  globals: { theme: 'dark' },
};
