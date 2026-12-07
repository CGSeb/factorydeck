import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, mocked, userEvent, waitFor, within } from 'storybook/test';
import { IssueTrackerSection } from './IssueTrackerSection.tsx';
import type {
  LoadProjectTracker,
  SwitchOutcome,
  SwitchToGitHost,
  TrackerLoad,
} from './project-tracker-api.ts';
import {
  gitHostTracker,
  linearFactory,
  linearTracker,
  optionsLoaderOf,
  switcherOf,
  trackerLoaderOf,
} from './project-tracker-fixtures.ts';
import { afterRefreshes, storyGate } from './story-gate.ts';

const linear: TrackerLoad = { status: 'ok', tracker: linearTracker() };

const switched: SwitchOutcome = {
  status: 'saved',
  tracker: gitHostTracker(linearFactory),
};

const meta = {
  component: IssueTrackerSection,
  args: {
    project: { id: 1, name: 'Billing' },
    gitHost: 'github',
    refreshSeconds: 0.02,
    loadProjectTracker: fn(trackerLoaderOf(linear)),
    loadTrackerOptions: fn(optionsLoaderOf()),
    switchToGitHost: fn(switcherOf(switched)),
  },
} satisfies Meta<typeof IssueTrackerSection>;

export default meta;

type Story = StoryObj<typeof meta>;

const QUESTION = 'Collect tickets from GitHub issues again?';
const USE = 'Use the git host';
const JOBS = "Wait for the project's queued and running jobs to end.";

async function confirmSwitch(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: USE }));
  const dialog = within(await canvas.findByRole('dialog', { name: QUESTION }));
  await userEvent.click(dialog.getByRole('button', { name: USE }));
}

const heldSwitch = storyGate();

export const ClosedWhileSwitching: Story = {
  name: 'Use the git host: closed while it runs, a failure does not open it again',
  args: {
    switchToGitHost: fn<SwitchToGitHost>(async (): Promise<SwitchOutcome> => {
      await heldSwitch.passed();
      return { status: 'failed', message: JOBS };
    }),
  },
  beforeEach: () => {
    heldSwitch.close();
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await confirmSwitch(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: 'Switching…' }),
    ).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    heldSwitch.open();
    await mocked(args.switchToGitHost).mock.results[0]?.value;
    await afterRefreshes([args.loadProjectTracker], 2);
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(canvas.queryByText(JOBS)).toBeNull();
    await expect(canvas.getByText('acme · Linear · acme')).toBeVisible();
  },
};

const staleRefresh = storyGate();
const laterRefresh = storyGate();

let refreshCalls = 0;

async function staleThenHeld(): Promise<TrackerLoad> {
  refreshCalls += 1;
  if (refreshCalls === 2) await staleRefresh.passed();
  if (refreshCalls > 2) await laterRefresh.passed();
  return linear;
}

export const StaleRefreshAfterSwitch: Story = {
  name: 'Use the git host: a refresh started before the switch does not bring Linear back',
  args: { loadProjectTracker: fn<LoadProjectTracker>(staleThenHeld) },
  beforeEach: () => {
    refreshCalls = 0;
    staleRefresh.close();
    laterRefresh.close();
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('acme · Linear · acme')).toBeVisible();
    await calledTimes(args.loadProjectTracker, 2);
    await confirmSwitch(canvasElement);
    await expect(
      await canvas.findByText('Tickets are the issues of GitHub.'),
    ).toBeVisible();
    staleRefresh.open();
    await mocked(args.loadProjectTracker).mock.results[1]?.value;
    await calledTimes(args.loadProjectTracker, 3);
    await expect(
      canvas.getByText('Tickets are the issues of GitHub.'),
    ).toBeVisible();
    await expect(canvas.queryByText('acme · Linear · acme')).toBeNull();
    await expect(canvas.queryByRole('button', { name: USE })).toBeNull();
  },
};

async function calledTimes(
  load: LoadProjectTracker,
  count: number,
): Promise<void> {
  await waitFor(
    () => expect(mocked(load).mock.calls.length).toBeGreaterThanOrEqual(count),
    { timeout: 5000 },
  );
}
