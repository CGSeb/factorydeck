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
  restartedRunner,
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
    'Online · just now',
    'AgentsClaude CodeCodexLabelsgpulinuxProjectsAll projectsVersion2.2.0',
    'Sample feature 41 (#41)42 minBuilding · Alpha · job 41Sample bug (#7)5 minFixing · Beta · job 42',
    '2 of 4 slots free',
    '',
  ],
  [
    'ci-vm',
    'Grace',
    'Online · just now',
    'AgentsClaude CodeLabelsProjectsAll projectsVersion2.3.0',
    'Sample feature 43 (#43)2 h 00 minAnswering · Alpha · job 43ENG-121 minRevising · Alpha · job 44',
    'Its only slot is busy',
    '',
  ],
  [
    'old-box',
    'Ada',
    'Not responding · 3 h ago',
    'AgentsClaude CodeLabelsProjectsAll projectsVersion2.2.0',
    '',
    '2 slots · idle while not responding',
    'Remove',
  ],
  [
    'spare-vm',
    'Grace',
    'Not responding · 2 d ago',
    'AgentsNoneLabelsProjectsAll projectsVersion2.2.0',
    '',
    '2 slots · idle while not responding',
    'Remove',
  ],
  [
    'stuck-vm',
    'Ada',
    'Not responding · 5 min ago',
    'AgentsClaude CodeLabelsProjectsAll projectsVersion2.2.0',
    'Sample feature 45 (#45)30 minBuilding · Alpha · job 45',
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
    ).toHaveLength(3);
    await expect(canvas.queryByRole('article')).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-runner-capacity .fd-skeleton-shape'),
    ).not.toBeNull();
    await expect(canvas.queryByText(/^Slots in use/)).toBeNull();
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
      'https://github.com/CGSeb/factorydeck/blob/main/docs/guide/runner.md',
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
    const online = canvas.getAllByText(/^Online · /)[0];
    await expect(online).toHaveAttribute('data-tone', 'success');
    const quiet = canvas.getAllByText(/^Not responding · /)[0];
    await expect(quiet).toHaveAttribute('data-tone', 'neutral');
    const seen = list.querySelector('time[datetime="2026-03-12T07:00:00Z"]');
    await expect(seen?.getAttribute('title')).not.toBe('');
  },
};

export const CapacityMeter: Story = {
  name: 'Slots in use in the header',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('list', { name: 'Runners' });
    const header = canvasElement.querySelector('.fd-page-header');
    await expect(header).toContainElement(
      canvas.getByRole('list', { name: 'Runners' }),
    );
    await expect(canvas.getByText('Slots in use · 4 of 11')).toBeVisible();
    const segments = [
      ...canvasElement.querySelectorAll('.fd-runner-capacity-segments > span'),
    ];
    await expect(segments).toHaveLength(11);
    await expect(
      segments.filter(
        (segment) => segment.getAttribute('data-busy') === 'true',
      ),
    ).toHaveLength(4);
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

export const AnswerAndChangesJobs: Story = {
  name: 'Answer and changes jobs named like the Jobs page',
  args: { loadRunners: runnersLoaderOf(runnersResponse([restartedRunner])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('list', { name: 'Runners' });
    await expect(
      canvas.getByRole('link', {
        name: 'Answer and fix Sample feature 43 (#43)',
      }),
    ).toHaveAttribute('href', '/jobs/43');
    await expect(
      canvas.getByRole('link', { name: 'Changes on #57 for ENG-12' }),
    ).toHaveAttribute('href', '/jobs/44');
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
