import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ADD_PROJECT_TITLE } from './AddProjectDialog.tsx';
import {
  defaultRemoverOf,
  defaultSaverOf,
  defaultTokensView,
  githubNone,
  githubSaved,
  gitlabNone,
} from './default-tokens-fixtures.ts';
import {
  READY_MANIFEST,
  appRead,
  someApp,
  starterOf,
  unreachableRead,
} from './github-app-fixtures.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import type { ProjectsView } from './projects-api.ts';
import {
  PROJECTS_NOW,
  addedProject,
  addingAnswer,
  projectsResponse,
  somePendingRemotes,
  someProjects,
} from './projects-list-fixtures.ts';
import { ProjectsPage } from './ProjectsPage.tsx';
import { memoryDataRouter } from './story-router.ts';
import {
  heldAfterFirst,
  nextTask,
  storyGate,
  type StoryGate,
} from './story-gate.ts';

const ok = projectsResponse(someProjects, somePendingRemotes);
const down: ProjectsView = { status: 'unreachable', refreshSeconds: 0 };

function twoStepsDown(
  fall: StoryGate,
  recover: StoryGate,
): () => Promise<ProjectsView> {
  fall.close();
  recover.close();
  let calls = 0;
  return async () => {
    calls += 1;
    if (calls === 1) return { ...ok, refreshSeconds: 0 };
    if (calls === 2) {
      await fall.passed();
      return down;
    }
    await recover.passed();
    return ok;
  };
}

const fall = storyGate();
const recover = storyGate();
const recoverFall = storyGate();
const recoverBack = storyGate();

const meta = {
  component: ProjectsPage,
  args: {
    loadProjects: fn(twoStepsDown(fall, recover)),
    addProject: fn(addingAnswer({ status: 'added', project: addedProject })),
    removeProject: fn(() => Promise.resolve('removed' as const)),
    loadDefaultTokens: fn(() =>
      Promise.resolve(defaultTokensView([githubNone, gitlabNone])),
    ),
    saveDefaultToken: fn(
      defaultSaverOf({ status: 'saved', token: githubSaved }),
    ),
    removeDefaultToken: fn(defaultRemoverOf({ status: 'removed' })),
    loadGithubApp: fn(() => Promise.resolve(appRead(null))),
    startGithubApp: fn(starterOf(READY_MANIFEST)),
    forgetGithubApp: fn(),
    submitManifest: fn(),
    now: PROJECTS_NOW,
  },
  decorators: [
    (Story) =>
      memoryDataRouter('/projects', [
        { path: '/projects', element: <Story /> },
      ]),
  ],
} satisfies Meta<typeof ProjectsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function typeValues(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const [github] = await canvas.findAllByLabelText('Token');
  if (github === undefined) throw new Error('No Token field');
  await userEvent.type(github, 'ghp_typed');
  await userEvent.type(await canvas.findByLabelText('Organization'), 'acme');
  const saves = await canvas.findAllByRole('button', { name: 'Save token' });
  await expect(saves[0]).toBeEnabled();
}

async function expectKept(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const [github] = canvas.getAllByLabelText('Token');
  await expect(github).toHaveValue('ghp_typed');
  await expect(canvas.getByLabelText('Organization')).toHaveValue('acme');
  await expect(canvas.queryByText('Loading…')).toBeNull();
}

export const ListUnreachable: Story = {
  name: 'Unreachable list: the sections stay, the buttons that write are disabled',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await typeValues(canvasElement);
    fall.open();
    const message = await canvas.findByText(UNREACHABLE_MESSAGE);
    await expect(message).toBeVisible();
    await expect(message.closest('[role="status"]')).not.toBeNull();
    await expect(canvas.getAllByText(UNREACHABLE_MESSAGE)).toHaveLength(1);
    await expect(canvas.queryByText(/^\d+ projects/)).toBeNull();
    await expectKept(canvasElement);
    await expect(canvas.getByRole('table', { name: 'Projects' })).toBeVisible();
    await expect(
      canvas.getByRole('table', { name: 'Remotes not added yet' }),
    ).toBeVisible();
    const writes = [
      canvas.getByRole('button', { name: ADD_PROJECT_TITLE }),
      canvas.getByRole('button', { name: 'Remove Billing' }),
      canvas.getByRole('button', { name: 'Remove atlas' }),
      ...canvas.getAllByRole('button', { name: 'Save token' }),
      ...canvas.getAllByRole('button', { name: 'Remove token' }),
      canvas.getByRole('button', { name: 'Create GitHub App' }),
      ...canvas.getAllByRole('button', { name: /^Add / }),
    ];
    for (const button of writes) {
      await expect(button).toBeDisabled();
      await expect(button).not.toHaveAttribute('title');
    }
    await expect(canvas.getByRole('link', { name: 'Billing' })).toBeVisible();
    await userEvent.type(canvas.getByLabelText('Organization'), '{Enter}');
    await userEvent.type(
      canvas.getAllByLabelText('Token')[0] ?? canvasElement,
      '{Enter}',
    );
    await expect(canvas.getByLabelText('Organization')).toHaveValue('acme');
    await expect(canvas.getAllByLabelText('Token')[0]).toHaveValue('ghp_typed');
  },
};

export const ListRecovers: Story = {
  name: 'Unreachable list: when it answers again, the summary and the buttons return and the typed values stay',
  args: {
    loadProjects: fn(twoStepsDown(recoverFall, recoverBack)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await typeValues(canvasElement);
    recoverFall.open();
    await canvas.findByText(UNREACHABLE_MESSAGE);
    recoverBack.open();
    await expect(
      await canvas.findByText('3 projects · 2 remotes not added'),
    ).toBeVisible();
    await expect(canvas.queryByText(UNREACHABLE_MESSAGE)).toBeNull();
    await expect(
      canvas.getByRole('button', { name: ADD_PROJECT_TITLE }),
    ).toBeEnabled();
    await expect(
      canvas.getByRole('button', { name: 'Remove Billing' }),
    ).toBeEnabled();
    await expect(
      canvas.getByRole('button', { name: 'Create GitHub App' }),
    ).toBeEnabled();
    await expectKept(canvasElement);
  },
};

const tokensGate = storyGate();
const appGate = storyGate();

export const SectionUnreachableAfterData: Story = {
  name: 'Unreachable section read after data: the section keeps its data and its typed value',
  args: {
    loadProjects: fn(() => Promise.resolve(ok)),
    loadDefaultTokens: fn(
      heldAfterFirst(tokensGate, (call) =>
        call === 1
          ? defaultTokensView([githubNone, gitlabNone], true, 0)
          : { status: 'unreachable' as const, refreshSeconds: 0 },
      ),
    ),
    loadGithubApp: fn(
      heldAfterFirst(appGate, (call) =>
        call === 1 ? appRead(null, true, 0) : unreachableRead,
      ),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await typeValues(canvasElement);
    tokensGate.open();
    appGate.open();
    await expect(args.loadDefaultTokens).toHaveBeenCalledTimes(2);
    await expect(args.loadGithubApp).toHaveBeenCalledTimes(2);
    await nextTask();
    await expect(canvas.queryByText(UNREACHABLE_MESSAGE)).toBeNull();
    await expectKept(canvasElement);
    await expect(
      canvas.getAllByRole('button', { name: 'Save token' })[0],
    ).toBeEnabled();
    await expect(
      canvas.getByRole('button', { name: 'Create GitHub App' }),
    ).toBeEnabled();
    await expect(
      canvas.getByRole('button', { name: ADD_PROJECT_TITLE }),
    ).toBeEnabled();
  },
};

const appFall = storyGate();

export const ListUnreachableWithAppAndDialog: Story = {
  name: 'Unreachable list with a GitHub App: Forget app is disabled, a dialog already open stays open and can confirm',
  args: {
    loadProjects: fn(twoStepsDown(appFall, storyGate())),
    loadGithubApp: fn(() => Promise.resolve(appRead(someApp))),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Forget app' }),
    );
    const dialog = await canvas.findByRole('dialog');
    appFall.open();
    await canvas.findByText(UNREACHABLE_MESSAGE);
    await expect(canvas.getByRole('dialog')).toBeVisible();
    await expect(
      within(dialog).getByRole('button', { name: 'Forget app' }),
    ).toBeEnabled();
    await userEvent.keyboard('{Escape}');
    await expect(
      await canvas.findByRole('button', { name: 'Forget app' }),
    ).toBeDisabled();
  },
};
