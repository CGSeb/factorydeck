import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, userEvent, within } from 'storybook/test';
import type { AccountView } from './components/Sidebar.tsx';
import { WelcomePanel } from './WelcomePanel.tsx';

function accountOf(role: 'manager' | 'dev'): AccountView {
  return {
    status: 'account',
    account: { id: 1, email: 'ada@example.test', name: 'Ada', role },
  };
}

const manager = accountOf('manager');
const developer = accountOf('dev');

const ORIGIN = 'https://deck.example.test';

const meta = {
  component: WelcomePanel,
  args: {
    viewer: manager,
    hasProject: false,
    pendingRemoteCount: 0,
    projectsHref: '/projects',
    origin: ORIGIN,
  },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof WelcomePanel>;

export default meta;

type Story = StoryObj<typeof meta>;

const FIRST_TEXT =
  'FactoryDeck shows the projects your team adds by their git remote. Add the first one to start.';
const WAITING_TEXT =
  "A manager adds the team's projects. Ask one to add yours.";

function contents(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('.fd-empty h1, .fd-empty p')].map(
    (element) => element.textContent,
  );
}

function stepTexts(canvasElement: HTMLElement): (string | null)[] {
  return within(canvasElement)
    .getAllByRole('listitem')
    .map((step) => step.textContent);
}

function codes(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('code')].map(
    (code) => code.textContent,
  );
}

export const ManagerWithoutProject: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(contents(canvasElement)).toEqual([
      'No project yet',
      'Add your first project',
      FIRST_TEXT,
      'Add a project',
    ]);
    const link = canvas.getByRole('link', { name: 'Add a project' });
    await expect(link).toHaveAttribute('href', '/projects');
    await userEvent.tab();
    await expect(link).toHaveFocus();
    await expect(canvas.queryByRole('list')).toBeNull();
  },
};

async function showsTheWaitingScreen({
  canvasElement,
}: {
  canvasElement: HTMLElement;
}): Promise<void> {
  await expect(contents(canvasElement)).toEqual([
    'No project yet',
    'Waiting for a project',
    WAITING_TEXT,
  ]);
  await expect(within(canvasElement).queryByRole('link')).toBeNull();
}

export const DeveloperWithoutProject: Story = {
  args: { viewer: developer, pendingRemoteCount: 2 },
  play: showsTheWaitingScreen,
};

export const RoleUnavailable: Story = {
  args: { viewer: { status: 'unavailable' }, pendingRemoteCount: 2 },
  play: showsTheWaitingScreen,
};

async function showsTheConnectScreen({
  canvasElement,
}: {
  canvasElement: HTMLElement;
}): Promise<void> {
  const canvas = within(canvasElement);
  await expect(
    canvas.getByRole('heading', { name: 'Connect your machine' }),
  ).toBeVisible();
  await expect(canvas.getByText('No session yet')).toBeVisible();
  await expect(stepTexts(canvasElement)).toEqual([
    'Install the CLI (Node 22 or later): npm install -g factorydeck',
    `Log in to this instance: factorydeck login ${ORIGIN}`,
    'Send your sessions after each agent turn: factorydeck hooks install',
  ]);
  await expect(codes(canvasElement)).toEqual([
    'npm install -g factorydeck',
    `factorydeck login ${ORIGIN}`,
    'factorydeck hooks install',
    'docs/agents/factory.yml',
    `dashboard: url: ${ORIGIN}`,
    '/setup-factory',
  ]);
  await expect(contents(canvasElement).slice(-2)).toEqual([
    `A project sends here once its docs/agents/factory.yml, committed in the repository, holds dashboard: url: ${ORIGIN}. One person adds it with /setup-factory (dashboard option) and commits it; whoever clones the project afterwards has nothing to do.`,
    'Sessions show here once a machine sends them.',
  ]);
  await expect(canvas.queryByRole('link')).toBeNull();
}

export const ProjectWithoutSession: Story = {
  args: { hasProject: true },
  play: showsTheConnectScreen,
};

export const ProjectWithoutSessionForADeveloper: Story = {
  args: { hasProject: true, viewer: developer, pendingRemoteCount: 3 },
  play: showsTheConnectScreen,
};

export const OnePendingRemote: Story = {
  args: { pendingRemoteCount: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(contents(canvasElement)).toEqual([
      'No project yet',
      'Add your first project',
      'Sessions arrived from 1 remote not added yet. Review them',
      FIRST_TEXT,
      'Add a project',
    ]);
    await expect(
      canvas.getByRole('link', { name: 'Review them' }),
    ).toHaveAttribute('href', '/projects');
  },
};

export const SeveralPendingRemotes: Story = {
  args: { hasProject: true, pendingRemoteCount: 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(contents(canvasElement).slice(1, 3)).toEqual([
      'Connect your machine',
      'Sessions arrived from 3 remotes not added yet. Review them',
    ]);
    await expect(
      canvas.getByRole('link', { name: 'Review them' }),
    ).toHaveAttribute('href', '/projects');
  },
};

export const RoleLoading: Story = {
  args: { viewer: { status: 'loading' }, pendingRemoteCount: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('No project yet')).toBeVisible();
    await expect(canvas.queryByRole('heading')).toBeNull();
    await expect(canvas.queryByRole('link')).toBeNull();
    await expect(
      canvas.getByText(FIRST_TEXT).closest('.fd-empty-reserved'),
    ).toHaveAttribute('aria-hidden', 'true');
    await expect(contents(canvasElement)).toEqual([
      'No project yet',
      'Add your first project',
      'Sessions arrived from 2 remotes not added yet. Review them',
      FIRST_TEXT,
      'Add a project',
    ]);
  },
};

export const RoleLoadingWithProject: Story = {
  args: {
    viewer: { status: 'loading' },
    hasProject: true,
    pendingRemoteCount: 2,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { name: 'Connect your machine' }),
    ).toBeVisible();
    const line = canvas.getByText(/^Sessions arrived from 2 remotes/);
    await expect(line).toHaveClass('fd-empty-reserved');
    await expect(line).toHaveAttribute('aria-hidden', 'true');
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};
