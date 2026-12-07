import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { IssueTrackerSection } from './IssueTrackerSection.tsx';
import type {
  LoadProjectTracker,
  LoadTrackerOptions,
  OptionsLoad,
  SwitchOutcome,
  TrackerLoad,
} from './project-tracker-api.ts';
import {
  gitHostTracker,
  linearFactory,
  linearTracker,
  optionsLoaderOf,
  switcherOf,
  teamStates,
  trackerLoaderOf,
} from './project-tracker-fixtures.ts';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';

const ownKey = linearTracker({
  ownToken: { setAt: '2026-03-12T10:00:00Z', setBy: { id: 1, name: 'Ada' } },
});

const meta = {
  component: IssueTrackerSection,
  args: {
    project: { id: 1, name: 'Billing' },
    gitHost: 'github',
    refreshSeconds: 3600,
    loadProjectTracker: fn(trackerLoaderOf({ status: 'ok', tracker: ownKey })),
    loadTrackerOptions: fn(optionsLoaderOf()),
    switchToGitHost: fn(
      switcherOf({ status: 'saved', tracker: gitHostTracker(linearFactory) }),
    ),
  },
} satisfies Meta<typeof IssueTrackerSection>;

export default meta;

type Story = StoryObj<typeof meta>;

const QUESTION = 'Collect tickets from GitHub issues again?';

async function openSwitch(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: 'Use the git host' }),
  );
  return within(await canvas.findByRole('dialog', { name: QUESTION }));
}

function pendingSwitch(): (id: number) => Promise<SwitchOutcome> {
  return () => new Promise<SwitchOutcome>(() => undefined);
}

export const Confirmation: Story = {
  name: 'Use the git host: confirmed, the section shows the answer',
  play: async ({ canvasElement, args }) => {
    const dialog = await openSwitch(canvasElement);
    await expect(
      dialog.getByText(
        "Collected Linear tickets are removed from FactoryDeck. The project's own Linear key is removed.",
      ),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.click(
      dialog.getByRole('button', { name: 'Use the git host' }),
    );
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Tickets are the issues of GitHub.'),
    ).toBeVisible();
    await expect(args.switchToGitHost).toHaveBeenCalledWith(1);
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(
        canvas.getByRole('heading', { name: 'Issue tracker' }),
      ).toHaveFocus(),
    );
    await expect(
      canvas.getByText(
        "docs/agents/factory.yml sets tracker.kind to linear, but this project reads its git host's issues.",
      ),
    ).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: 'Use the git host' }),
    ).toBeNull();
  },
};

export const Switching: Story = {
  name: 'Use the git host: Switching… while the request runs',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({ status: 'ok', tracker: linearTracker() }),
    ),
    switchToGitHost: fn(pendingSwitch()),
    gitHost: null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Use the git host' }),
    );
    const dialog = within(
      await canvas.findByRole('dialog', {
        name: "Collect tickets from the git host's issues again?",
      }),
    );
    await expect(
      dialog.getByText(
        'Collected Linear tickets are removed from FactoryDeck.',
      ),
    ).toBeVisible();
    await userEvent.click(
      dialog.getByRole('button', { name: 'Use the git host' }),
    );
    await expect(
      await dialog.findByRole('button', { name: 'Switching…' }),
    ).toBeDisabled();
  },
};

export const Cancelled: Story = {
  name: 'Use the git host: Escape closes the confirmation',
  play: async ({ canvasElement, args }) => {
    await openSwitch(canvasElement);
    await userEvent.keyboard('{Escape}');
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(args.switchToGitHost).not.toHaveBeenCalled();
    await expect(canvas.getByText('acme · Linear · acme')).toBeVisible();
  },
};

export const JobsRunning: Story = {
  name: 'Use the git host: refused with JOBS_RUNNING',
  args: {
    switchToGitHost: fn(
      switcherOf({
        status: 'failed',
        message: "Wait for the project's queued and running jobs to end.",
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const dialog = await openSwitch(canvasElement);
    await userEvent.click(
      dialog.getByRole('button', { name: 'Use the git host' }),
    );
    await expect(
      await dialog.findByText(
        "Wait for the project's queued and running jobs to end.",
      ),
    ).toBeVisible();
    await expect(
      dialog.getByRole('button', { name: 'Use the git host' }),
    ).toBeEnabled();
    await expect(
      within(canvasElement).getByText('acme · Linear · acme'),
    ).toBeVisible();
  },
};

export const SwitchProjectGone: Story = {
  name: 'Use the git host: the project is no longer there',
  args: { switchToGitHost: fn(switcherOf({ status: 'missing' })) },
  play: async ({ canvasElement }) => {
    const dialog = await openSwitch(canvasElement);
    await userEvent.click(
      dialog.getByRole('button', { name: 'Use the git host' }),
    );
    await expect(
      await dialog.findByText('Billing is no longer in FactoryDeck.'),
    ).toBeVisible();
  },
};

export const DatabaseDown: Story = {
  name: 'The GET failing with 503',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({ status: 'failed', message: DATABASE_UNREACHABLE }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(DATABASE_UNREACHABLE)).toBeVisible();
    await expect(canvas.queryByText('Loading…')).toBeNull();
  },
};

export const ProjectGone: Story = {
  name: 'The GET failing with 404',
  args: {
    loadProjectTracker: fn(trackerLoaderOf({ status: 'missing' })),
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(
        'Billing is no longer in FactoryDeck.',
      ),
    ).toBeVisible();
  },
};

const failedRefresh = storyGate();

export const RefreshFailsAfterSuccess: Story = {
  name: 'A refresh that fails keeps the last answer, then a success clears the message',
  args: {
    refreshSeconds: 0.02,
    loadProjectTracker: fn<LoadProjectTracker>(
      heldAfterFirst(failedRefresh, (call): TrackerLoad => {
        if (call === 2)
          return { status: 'failed', message: SERVER_UNREACHABLE };
        return { status: 'ok', tracker: linearTracker() };
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('acme · Linear · acme')).toBeVisible();
    await expect(canvas.queryByText(SERVER_UNREACHABLE)).toBeNull();
    failedRefresh.open();
    await expect(await canvas.findByText(SERVER_UNREACHABLE)).toBeVisible();
    await expect(canvas.getByText('acme · Linear · acme')).toBeVisible();
    await waitFor(
      () => expect(canvas.queryByText(SERVER_UNREACHABLE)).toBeNull(),
      { timeout: 5000 },
    );
    await expect(canvas.getByText('acme · Linear · acme')).toBeVisible();
  },
};

const heldOptions = storyGate();

function elementsBefore(root: HTMLElement, element: Element): Element[] {
  const all = [...root.querySelectorAll('*')];
  return all.slice(0, all.indexOf(element));
}

export const MarksArrive: Story = {
  name: 'Missing marks arrive at the end of the same lines, and the options are read once',
  args: {
    refreshSeconds: 0.02,
    loadProjectTracker: fn(
      trackerLoaderOf({
        status: 'ok',
        tracker: linearTracker({
          factory: {
            ...linearFactory,
            states: { ...linearFactory.states, review: 'Reviewing' },
          },
        }),
      }),
    ),
    loadTrackerOptions: fn<LoadTrackerOptions>(
      async (): Promise<OptionsLoad> => {
        await heldOptions.passed();
        return { status: 'ok', states: teamStates };
      },
    ),
  },
  beforeEach: () => {
    heldOptions.close();
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const review = await canvas.findByText('Review → Reviewing');
    const before = elementsBefore(canvasElement, review);
    await expect(canvas.queryByText(/Missing in/)).toBeNull();
    heldOptions.open();
    await expect(await canvas.findByText(/Missing in ENG/)).toBeVisible();
    await expect(canvas.getByText('Review → Reviewing')).toBe(review);
    await expect(review).toHaveTextContent(
      'Review → Reviewing · Missing in ENG',
    );
    await expect(elementsBefore(canvasElement, review)).toEqual(before);
    const warning = canvas.getByText(
      'Add these statuses to the Linear team ENG, or change docs/agents/factory.yml.',
    );
    await expect(
      review.compareDocumentPosition(warning) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await afterRefreshes([args.loadProjectTracker], 3);
    await expect(args.loadTrackerOptions).toHaveBeenCalledTimes(1);
  },
};

export const NoCompletedStatus: Story = {
  name: 'Missing statuses: the team has no completed status',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({ status: 'ok', tracker: linearTracker() }),
    ),
    loadTrackerOptions: fn(
      optionsLoaderOf({
        status: 'ok',
        states: teamStates.filter(({ type }) => type !== 'completed'),
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        'Add these statuses to the Linear team ENG, or change docs/agents/factory.yml.',
      ),
    ).toBeVisible();
    await expect(canvas.getAllByRole('listitem').at(-1)).toHaveTextContent(
      "Done → The team's first completed status · Missing in ENG",
    );
  },
};
