import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  RUNNERS_NOW,
  agentlessRunner,
  busyQuietRunner,
  closedRunner,
  fullRunner,
  inheritingRunner,
  limitedRunner,
  oneSlotRunner,
  onlineRunner,
  outdatedRunner,
  pausedRunner,
  quietRunner,
  restartedRunner,
  tokenRunner,
} from './runners-fixtures.ts';
import { RunnerCards } from './RunnerCards.tsx';

const meta = {
  component: RunnerCards,
  args: {
    runners: [restartedRunner, agentlessRunner],
    now: RUNNERS_NOW,
    manager: true,
    onRemove: fn(),
  },
} satisfies Meta<typeof RunnerCards>;

export default meta;

type Story = StoryObj<typeof meta>;

function card(canvasElement: HTMLElement, name: string): HTMLElement {
  return within(canvasElement).getByRole('article', { name });
}

function factsOf(element: HTMLElement): string[] {
  return [...element.querySelectorAll('.fd-runner-facts > *')].map(
    (cell) => cell.textContent,
  );
}

function jobLinks(element: HTMLElement): HTMLElement[] {
  return within(element).queryAllByRole('link');
}

export const ForAManager: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('article')).toHaveLength(2);
    await expect(canvas.queryByText('2 / 1')).toBeNull();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Remove spare-vm' }),
    );
    await expect(args.onRemove).toHaveBeenCalledWith(agentlessRunner);
    await expect(
      canvas.queryByRole('button', { name: 'Remove ci-vm' }),
    ).toBeNull();
  },
};

export const ForADev: Story = {
  args: { manager: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('article')).toHaveLength(2);
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-runner-card-actions'),
    ).toBeNull();
  },
};

export const NoJob: Story = {
  name: 'A runner with no job',
  args: { runners: [onlineRunner, quietRunner], manager: false },
  play: async ({ canvasElement }) => {
    const idle = card(canvasElement, 'old-box');
    await expect(jobLinks(idle)).toHaveLength(0);
    await expect(
      within(idle).getByText('2 slots · idle while not responding'),
    ).toBeVisible();
    await expect(factsOf(idle)).toEqual([
      'Agents',
      'Claude Code',
      'Labels',
      '',
      'Projects',
      'All projects',
      'Version',
      '2.2.0',
    ]);
  },
};

export const JobsFillEverySlot: Story = {
  name: 'Jobs filling every slot',
  args: { runners: [fullRunner, restartedRunner], manager: false },
  play: async ({ canvasElement }) => {
    const full = card(canvasElement, 'full-box');
    const links = jobLinks(full);
    await expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/jobs/46',
      '/jobs/47',
    ]);
    await expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'Build Sample feature 46 (#46)',
      'Fix Sample feature 47 (#47)',
    ]);
    await expect(within(full).getByText('All 2 slots busy')).toBeVisible();
    await expect(full.querySelectorAll('.fd-runner-free i')).toHaveLength(0);
    await expect(
      full.querySelectorAll('.fd-runner-job-dot[data-phase="running"]'),
    ).toHaveLength(2);
    const restarted = card(canvasElement, 'ci-vm');
    await expect(
      jobLinks(restarted).map((link) => link.getAttribute('aria-label')),
    ).toEqual([
      'Answer and fix Sample feature 43 (#43)',
      'Changes on #57 for ENG-12',
    ]);
    await expect(
      within(restarted).getByText('Its only slot is busy'),
    ).toBeVisible();
    await expect(within(restarted).getByText('2 h 00 min')).toBeVisible();
  },
};

export const OneFreeSlotOfOne: Story = {
  name: 'One free slot of one',
  args: { runners: [oneSlotRunner], manager: false },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('1 of 1 slot free'),
    ).toBeVisible();
  },
};

export const NotResponding: Story = {
  name: 'Not responding, still holding a job',
  args: { runners: [busyQuietRunner], manager: false },
  play: async ({ canvasElement }) => {
    const quiet = card(canvasElement, 'stuck-vm');
    await expect(quiet).toHaveAttribute('data-online', 'false');
    await expect(
      within(quiet).getByText('Not responding · 5 min ago'),
    ).toHaveAttribute('data-tone', 'neutral');
    await expect(quiet.querySelector('.fd-runner-state-dot')).toHaveAttribute(
      'data-pulse',
      'false',
    );
    await expect(jobLinks(quiet)).toHaveLength(1);
    await expect(within(quiet).getByText('30 min')).toBeVisible();
    await expect(within(quiet).getByText('1 of 2 slots free')).toBeVisible();
  },
};

export const UpdateAvailable: Story = {
  name: 'Update available',
  args: { runners: [outdatedRunner, oneSlotRunner], manager: false },
  play: async ({ canvasElement }) => {
    const outdated = card(canvasElement, 'old-cli');
    await expect(within(outdated).getByText('Update available')).toBeVisible();
    await expect(factsOf(outdated).at(-1)).toBe('2.1.0Update available');
    await expect(
      within(card(canvasElement, 'small-vm')).queryByText('Update available'),
    ).toBeNull();
  },
};

export const PausedJob: Story = {
  name: 'A paused and a cancelling job',
  args: { runners: [pausedRunner], manager: false },
  play: async ({ canvasElement }) => {
    const paused = card(canvasElement, 'limit-box');
    const [pausedLine, cancelling] = jobLinks(paused);
    await expect(pausedLine).toHaveTextContent(/Paused · Resumes 12 Mar, /);
    await expect(
      pausedLine?.querySelector('.fd-runner-job-status'),
    ).toHaveAttribute('data-tone', 'warning');
    await expect(pausedLine).toHaveTextContent('Building · Alpha · job');
    await expect(cancelling).toHaveTextContent('Cancelling…');
    await expect(
      paused.querySelectorAll('.fd-runner-job-dot[data-phase="running"]'),
    ).toHaveLength(0);
    await expect(within(paused).getByText('1 of 3 slots free')).toBeVisible();
  },
};

export const RunnerOfAToken: Story = {
  name: 'Runner of a runner token',
  args: { runners: [tokenRunner, restartedRunner], manager: false },
  play: async ({ canvasElement }) => {
    await expect(
      within(card(canvasElement, 'fleet-1')).getByText('build-fleet (token)'),
    ).toBeVisible();
    await expect(
      within(card(canvasElement, 'ci-vm')).getByText('Grace'),
    ).toBeVisible();
  },
};

function projectsOf(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('.fd-runner-card-projects')].map(
    (cell) => cell.textContent,
  );
}

export const ProjectsOfEachRunner: Story = {
  name: 'Projects of each runner',
  args: {
    runners: [restartedRunner, limitedRunner, inheritingRunner, closedRunner],
    manager: false,
  },
  play: async ({ canvasElement }) => {
    await expect(projectsOf(canvasElement)).toEqual([
      'All projects',
      'alpha, gammaOwn choice',
      'Beta',
      'NoneOwn choice',
    ]);
  },
};

export const EditProjects: Story = {
  name: 'Edit projects of a runner',
  args: {
    runners: [limitedRunner, closedRunner],
    manager: true,
    onEditProjects: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const buttons = canvas.getAllByRole('button');
    await expect(buttons.map((button) => button.textContent)).toEqual([
      'Edit projects',
      'Edit projects',
      'Remove',
    ]);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit projects of closed-vm' }),
    );
    await expect(args.onEditProjects).toHaveBeenCalledWith(
      closedRunner,
      1,
      expect.any(HTMLElement),
    );
  },
};

export const Leaving: Story = {
  name: 'A runner leaving after Remove',
  args: {
    runners: [onlineRunner, quietRunner],
    manager: true,
    leaving: new Set([quietRunner.id]),
  },
  play: async ({ canvasElement }) => {
    await expect(card(canvasElement, 'old-box')).toHaveAttribute(
      'data-leaving',
      'true',
    );
    await expect(card(canvasElement, 'build-box')).toHaveAttribute(
      'data-leaving',
      'false',
    );
  },
};

export const PulsingDots: Story = {
  name: 'Only an online runner and a running job pulse',
  args: { runners: [onlineRunner, busyQuietRunner], manager: false },
  play: async ({ canvasElement }) => {
    await expect(
      card(canvasElement, 'build-box').querySelector('.fd-runner-state-dot'),
    ).toHaveAttribute('data-pulse', 'true');
    await expect(
      card(canvasElement, 'stuck-vm').querySelector('.fd-runner-state-dot'),
    ).toHaveAttribute('data-pulse', 'false');
  },
};
