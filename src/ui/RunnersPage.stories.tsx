import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, within } from 'storybook/test';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import {
  RUNNERS_NOW,
  RUNNERS_ORIGIN,
  agentlessRunner,
  onlineRunner,
  pendingRunners,
  quietRunner,
  removeAnswer,
  runnersLoaderOf,
  runnersResponse,
  someRunners,
} from './runners-fixtures.ts';
import { RunnersPage } from './RunnersPage.tsx';

const meta = {
  component: RunnersPage,
  args: {
    loadRunners: runnersLoaderOf(runnersResponse(someRunners)),
    removeRunner: fn(removeAnswer({ status: 'removed' })),
    manager: true,
    origin: RUNNERS_ORIGIN,
    now: RUNNERS_NOW,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/runners']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof RunnersPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function cardTexts(canvasElement: HTMLElement): string[][] {
  return [...canvasElement.querySelectorAll('article.fd-runner-card')].map(
    (card) =>
      [
        card.querySelector('.fd-runner-name'),
        card.querySelector('.fd-runner-account'),
        card.querySelector('.fd-runner-state'),
        card.querySelector('.fd-runner-facts'),
        card.querySelector('.fd-runner-jobs'),
        card.querySelector('.fd-runner-free'),
        card.querySelector('.fd-runner-card-actions'),
      ].map((part) => part?.textContent ?? ''),
  );
}

const CARDS = [
  [
    'build-box',
    'Ada',
    'OnlineLast seen just now',
    'AgentsClaude CodeCodexLabelsgpulinuxProjectsAll projectsVersion2.2.0',
    'BuildSample feature 41 (#41)Alpharunning for 42 minFixSample bug (#7)Betarunning for 5 min',
    '2 of 4 slots free',
    '',
  ],
  [
    'ci-vm',
    'Grace',
    'OnlineLast seen just now',
    'AgentsClaude CodeLabelsProjectsAll projectsVersion2.3.0',
    'AnswerSample feature 43 (#43)Alpharunning for 2 h 00 minChangesENG-12Alpharunning for 1 min',
    '',
    '',
  ],
  [
    'old-box',
    'Ada',
    'Not respondingLast seen 3 h ago',
    'AgentsClaude CodeLabelsProjectsAll projectsVersion2.2.0',
    '',
    '2 of 2 slots free',
    'Remove',
  ],
  [
    'spare-vm',
    'Grace',
    'Not respondingLast seen 2 d ago',
    'AgentsNoneLabelsProjectsAll projectsVersion2.2.0',
    '',
    '2 of 2 slots free',
    'Remove',
  ],
  [
    'stuck-vm',
    'Ada',
    'Not respondingLast seen 5 min ago',
    'AgentsClaude CodeLabelsProjectsAll projectsVersion2.2.0',
    'BuildSample feature 45 (#45)Alpharunning for 30 min',
    '1 of 2 slots free',
    '',
  ],
];

export const Loading: Story = {
  args: { loadRunners: pendingRunners() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Runners' }),
    ).toBeVisible();
    await expect(canvas.getByRole('status', { name: 'Loading' })).toBeVisible();
    await expect(canvas.queryByText('Loading…')).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-page-summary .fd-skeleton-text'),
    ).not.toBeNull();
    await expect(
      canvasElement.querySelectorAll('.fd-runner-card .fd-skeleton-card'),
    ).toHaveLength(2);
    await expect(canvas.queryByRole('article')).toBeNull();
  },
};

export const Empty: Story = {
  args: { loadRunners: runnersLoaderOf(runnersResponse([])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByRole('region', { name: 'No runner yet.' });
    await expect(canvas.getByText('0 online · 0 runners')).toBeVisible();
    await expect(empty).toHaveTextContent(
      'Start one in a container or a virtual machine with:',
    );
    const commands = [...empty.querySelectorAll('code')].map(
      (code) => code.textContent,
    );
    await expect(commands).toEqual([
      `factorydeck login ${RUNNERS_ORIGIN}`,
      `factorydeck runner start ${RUNNERS_ORIGIN}`,
    ]);
    await expect(
      within(empty).getAllByRole('button', { name: /Copy/ }),
    ).toHaveLength(2);
    await expect(empty).toHaveTextContent(
      'Or run it in Docker: see Running a runner in Docker.',
    );
    const guide = within(empty).getByRole('link', {
      name: 'Running a runner in Docker',
    });
    await expect(guide).toHaveAttribute(
      'href',
      'https://github.com/CGSeb/factorydeck/blob/main/docs/runner.md',
    );
    await expect(guide).toHaveAttribute('target', '_blank');
    await expect(guide).toHaveAttribute('rel', 'noreferrer');
    await expect(canvas.queryByRole('article')).toBeNull();
  },
};

export const OnlineAndNotResponding: Story = {
  name: 'Online and not-responding runners',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole('list', { name: 'Runners' });
    await expect(canvas.getByText('2 online · 5 runners')).toBeVisible();
    await expect(canvas.queryByRole('table', { name: 'Runners' })).toBeNull();
    await expect(cardTexts(canvasElement)).toEqual(CARDS);
    await expect(
      [...list.querySelectorAll('article.fd-runner-card')].map((card) =>
        card.getAttribute('data-online'),
      ),
    ).toEqual(['true', 'true', 'false', 'false', 'false']);
    await expect(
      canvas.getByRole('link', { name: 'Build Sample feature 41 (#41)' }),
    ).toHaveAttribute('href', '/jobs/41');
    const online = canvas.getAllByText('Online')[0];
    await expect(online).toHaveAttribute('data-tone', 'success');
    const quiet = canvas.getAllByText('Not responding')[0];
    await expect(quiet).toHaveAttribute('data-tone', 'neutral');
    const seen = list.querySelector('time[datetime="2026-03-12T07:00:00Z"]');
    await expect(seen?.getAttribute('title')).not.toBe('');
  },
};

export const OneRunner: Story = {
  args: { loadRunners: runnersLoaderOf(runnersResponse([quietRunner])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('list', { name: 'Runners' });
    await expect(canvas.getByText('0 online · 1 runner')).toBeVisible();
  },
};

export const BusyRunner: Story = {
  name: 'A busy runner',
  args: { loadRunners: runnersLoaderOf(runnersResponse([onlineRunner])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('list', { name: 'Runners' });
    await expect(canvas.queryByText('2 / 4')).toBeNull();
    await expect(cardTexts(canvasElement)[0]?.[5]).toBe('2 of 4 slots free');
    await expect(canvas.queryByRole('button', { name: /^Remove/ })).toBeNull();
  },
};

export const WithoutAgents: Story = {
  name: 'A runner without agents',
  args: { loadRunners: runnersLoaderOf(runnersResponse([agentlessRunner])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('list', { name: 'Runners' });
    await expect(cardTexts(canvasElement)[0]?.[3]).toBe(
      'AgentsNoneLabelsProjectsAll projectsVersion2.2.0',
    );
  },
};

export const DevView: Story = {
  name: "A dev's view without Remove",
  args: { manager: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('list', { name: 'Runners' });
    await expect(
      canvasElement.querySelector('.fd-runner-card-actions'),
    ).toBeNull();
    await expect(canvas.queryByRole('button', { name: /^Remove/ })).toBeNull();
  },
};

export const LoadError: Story = {
  args: {
    loadRunners: runnersLoaderOf({
      status: 'unreachable',
      refreshSeconds: 3600,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(UNREACHABLE_MESSAGE)).toBeVisible();
    await expect(canvas.queryByRole('article')).toBeNull();
  },
};
