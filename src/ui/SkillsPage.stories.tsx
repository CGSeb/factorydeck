import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { noSkillUsage, skillsLoader, someSkills } from './skill-fixtures.ts';
import { SkillsPage } from './SkillsPage.tsx';
import { skillsRouter } from './stats-story.ts';

const meta = {
  title: 'StatsPage/Skills view',
  component: SkillsPage,
  decorators: [skillsRouter],
} satisfies Meta<typeof SkillsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function bodyRows(canvasElement: HTMLElement): HTMLElement[] {
  return within(within(canvasElement).getByRole('table', { name: 'Skills' }))
    .getAllByRole('row')
    .slice(1)
    .filter((row) => row.closest('tbody') !== null);
}

export const WithSkills: Story = {
  args: { loadSkills: skillsLoader(someSkills) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: 'kit:write-spec' });
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Stats' }),
    ).toBeVisible();
    await expect(
      canvas.getByText(
        '3 skills launched 7 times · 3.0M tokens in skill sessions',
      ),
    ).toBeVisible();
    await expect(
      canvas.getByRole('group', { name: 'Period' }),
    ).toBeInTheDocument();
    const table = canvas.getByRole('table', { name: 'Skills' });
    await expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Skill', 'Launches', 'Sessions', 'Tokens per launch', 'Tokens']);
    await expect(
      bodyRows(canvasElement).map(
        (row) => within(row).getByRole('rowheader').textContent,
      ),
    ).toEqual(['kit:write-spec', 'kit:review', 'deploy', 'No skill']);
    const first = bodyRows(canvasElement)[0];
    await expect(
      within(first ?? canvasElement)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
        .slice(0, 3),
    ).toEqual(['4', '3', '600.0K']);
    await expect(
      within(first ?? canvasElement).getByText('2.4M'),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'kit:write-spec' }),
    ).toHaveAttribute('href', '/stats/skills/kit%3Awrite-spec?period=all');
    const noSkill = bodyRows(canvasElement).at(-1) ?? canvasElement;
    await expect(within(noSkill).queryByRole('link')).toBeNull();
    await expect(
      within(noSkill)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
        .slice(0, 3),
    ).toEqual(['—', '—', '—']);
    await expect(within(noSkill).getByText('5.1M')).toBeVisible();
    await expect(
      noSkill.querySelector<HTMLElement>('[data-bar]')?.style.background,
    ).toBe('var(--fd-stage-backlog)');
    await expect(
      first?.querySelector<HTMLElement>('[data-bar]')?.style.background,
    ).toBe('var(--fd-accent-ink)');
    await expect(
      canvas.queryByText('No skills launched in this period.'),
    ).toBeNull();
  },
};

export const OneProject: Story = {
  args: { loadSkills: skillsLoader(someSkills) },
  parameters: {
    entry: '/stats/skills?period=all&project=%2Fhome%2Fdev%2Fexample-lib',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No skills launched in this period.');
    await expect(
      canvas.getByText(
        '0 skills launched 0 times · 0 tokens in skill sessions',
      ),
    ).toBeVisible();
    await waitFor(() => expect(bodyRows(canvasElement)).toHaveLength(1));
    await userEvent.click(canvas.getByRole('button', { name: 'Last 30 days' }));
    await expect(
      canvas.getByRole('status', { name: 'Address' }),
    ).toHaveTextContent('?period=30d&project=%2Fhome%2Fdev%2Fexample-lib');
  },
};

export const NoActivity: Story = {
  args: { loadSkills: skillsLoader([noSkillUsage]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No skills launched in this period.');
    await expect(canvas.getByText('No skill')).toBeVisible();
    await expect(canvas.getByText('5.1M')).toBeVisible();
  },
};

export const Loading: Story = {
  args: { loadSkills: () => new Promise(() => undefined) },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('status', { name: 'Loading' });
  },
};

export const DatabaseUnreachable: Story = {
  args: {
    loadSkills: () =>
      Promise.resolve({ status: 'unreachable', refreshSeconds: 3600 }),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(
      'Database unreachable. Try again in a moment.',
    );
  },
};

export const ShareBar: Story = {
  name: 'Where the tokens of skill sessions go',
  args: { loadSkills: skillsLoader(someSkills) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('heading', {
        name: 'Where the tokens of skill sessions go',
      }),
    ).toBeVisible();
    await waitFor(async () => {
      await expect(
        canvasElement.querySelector('.fd-skeleton-leaving'),
      ).toBeNull();
    });
    await expect(canvas.getByText('sorted by tokens')).toBeVisible();
    const bar = await canvas.findByRole('img', {
      name: /^Tokens of skill sessions by skill: /,
    });
    const segments = [
      ...bar.querySelectorAll<HTMLElement>('[data-share-segment]'),
    ];
    const dots = [
      ...canvasElement.querySelectorAll<HTMLElement>('.fd-skill-dot'),
    ];
    await expect(dots.map((dot) => dot.style.background)).toEqual(
      segments.map((segment) => segment.style.background),
    );
  },
};

export const NoSkillTokens: Story = {
  name: 'No share bar without skill tokens',
  args: { loadSkills: skillsLoader([noSkillUsage]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Skills' });
    await expect(canvas.queryByRole('img')).toBeNull();
  },
};
