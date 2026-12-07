import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { IssueTrackerSection } from './IssueTrackerSection.tsx';
import {
  gitHostTracker,
  linearFactory,
  linearTracker,
  optionsLoaderOf,
  pendingTracker,
  switcherOf,
  teamStates,
  trackerLoaderOf,
} from './project-tracker-fixtures.ts';

const meta = {
  component: IssueTrackerSection,
  args: {
    project: { id: 1, name: 'Billing' },
    gitHost: 'github',
    refreshSeconds: 3600,
    loadProjectTracker: fn(
      trackerLoaderOf({ status: 'ok', tracker: gitHostTracker() }),
    ),
    loadTrackerOptions: fn(optionsLoaderOf()),
    switchToGitHost: fn(
      switcherOf({ status: 'saved', tracker: gitHostTracker() }),
    ),
  },
} satisfies Meta<typeof IssueTrackerSection>;

export default meta;

type Story = StoryObj<typeof meta>;

function linear(tracker = linearTracker()) {
  return fn(trackerLoaderOf({ status: 'ok', tracker }));
}

async function shows(canvasElement: HTMLElement, ...texts: string[]) {
  const canvas = within(canvasElement);
  for (const text of texts) {
    await expect(await canvas.findByText(text)).toBeVisible();
  }
  return canvas;
}

export const Loading: Story = {
  name: 'Loading: the panel waits for its first answer',
  args: { loadProjectTracker: fn(pendingTracker()) },
  play: async ({ canvasElement }) => {
    const canvas = await shows(canvasElement, 'Loading…');
    await expect(
      canvas.getByRole('heading', { name: 'Issue tracker' }),
    ).toBeVisible();
  },
};

export const GitHub: Story = {
  name: 'Git host as tracker on GitHub',
  play: async ({ canvasElement, args }) => {
    const canvas = await shows(
      canvasElement,
      'Tickets are the issues of GitHub.',
      'From docs/agents/factory.yml',
      'Ready → Not set',
    );
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(args.loadTrackerOptions).not.toHaveBeenCalled();
  },
};

export const UnknownGitHost: Story = {
  name: 'Git host as tracker with an unknown git host',
  args: { gitHost: null },
  play: async ({ canvasElement }) => {
    await shows(
      canvasElement,
      "Tickets are the issues of the project's git host.",
    );
  },
};

export const FactoryLinearOnGitHost: Story = {
  name: 'Warning: factory.yml set to Linear on a git host project',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({
        status: 'ok',
        tracker: gitHostTracker(linearFactory),
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    await shows(
      canvasElement,
      "docs/agents/factory.yml sets tracker.kind to linear, but this project reads its git host's issues.",
      'Tickets are the issues of GitHub.',
      'Ready → Todo',
    );
  },
};

export const LinearDefaults: Story = {
  name: "Linear tracker with the connection's team and key",
  args: { loadProjectTracker: linear() },
  play: async ({ canvasElement, args }) => {
    const canvas = await shows(
      canvasElement,
      'acme · Linear · acme',
      "ENG, the connection's default",
      "Uses the connection's key",
      'Blocked → Blocked',
    );
    await expect(canvas.getAllByText('Any')).toHaveLength(2);
    await expect(
      canvas.getAllByText('Not set', { selector: 'dd' }),
    ).toHaveLength(3);
    await expect(
      canvas.getByText("The team's first completed status"),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Use the git host' }),
    ).toBeVisible();
    await expect(args.loadTrackerOptions).toHaveBeenCalledWith(1, 2, 'ENG');
    await expect(canvas.queryByText(/Missing in/)).toBeNull();
    await expect(canvas.queryByText(/^Add these statuses/)).toBeNull();
  },
};

export const LinearChosen: Story = {
  name: 'Linear tracker with a project, a label and an own key',
  args: {
    loadProjectTracker: linear(
      linearTracker({
        team: 'ENG',
        project: { id: 'project-web', name: 'Web app' },
        label: 'web',
        ownToken: {
          setAt: '2026-03-12T10:00:00Z',
          setBy: { id: 1, name: 'Ada' },
        },
        factory: {
          ...linearFactory,
          team: 'ENG',
          project: 'Web app',
          label: 'web',
        },
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await shows(canvasElement, 'acme · Linear · acme');
    await expect(canvas.getAllByText('Web app')).toHaveLength(2);
    await expect(
      canvas.getByText(/^Own key set on/, { selector: 'dd' }),
    ).toHaveTextContent('Own key set on 12 Mar 2026 by Ada');
    await expect(canvas.getAllByText('ENG')).toHaveLength(2);
    await expect(canvas.getAllByText('web')).toHaveLength(2);
    await expect(
      canvas.queryByText(/^docs\/agents\/factory.yml sets/),
    ).toBeNull();
  },
};

export const OwnKeyOfDeletedAccount: Story = {
  name: 'Own key set by a deleted account',
  args: {
    loadProjectTracker: linear(
      linearTracker({
        ownToken: { setAt: '2026-03-12T10:00:00Z', setBy: null },
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(/^Own key set on/, { selector: 'dd' }),
    ).toHaveTextContent(/^Own key set on 12 Mar 2026$/);
    await expect(canvas.getByText('12 Mar 2026')).toHaveAttribute('title');
  },
};

export const FactoryNotRead: Story = {
  name: 'factory: null, not read yet',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({ status: 'ok', tracker: gitHostTracker(null) }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await shows(
      canvasElement,
      'FactoryDeck has not read docs/agents/factory.yml yet.',
    );
    await expect(canvas.queryByText(/→/)).toBeNull();
  },
};

export const FactoryNotLinear: Story = {
  name: 'Warning: factory.yml not set to Linear',
  args: {
    loadProjectTracker: linear(
      linearTracker({ factory: { ...linearFactory, kind: null } }),
    ),
  },
  play: async ({ canvasElement }) => {
    await shows(
      canvasElement,
      'docs/agents/factory.yml does not set tracker.kind to linear.',
    );
  },
};

export const Mismatches: Story = {
  name: 'Warning: team, project and label mismatches',
  args: {
    loadProjectTracker: linear(
      linearTracker({
        project: { id: 'project-web', name: 'Web app' },
        factory: {
          ...linearFactory,
          team: 'OPS',
          project: 'Mobile',
          label: 'factory',
        },
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await shows(
      canvasElement,
      'docs/agents/factory.yml sets tracker.team to OPS, not ENG.',
    );
    const warnings = canvas
      .getAllByRole('listitem')
      .filter((item) => item.textContent.startsWith('docs/agents'));
    await expect(warnings.map((item) => item.textContent)).toEqual([
      'docs/agents/factory.yml sets tracker.team to OPS, not ENG.',
      'docs/agents/factory.yml sets tracker.project to Mobile, not Web app.',
      'docs/agents/factory.yml sets tracker.label to factory, not any label.',
    ]);
  },
};

export const MissingStatuses: Story = {
  name: 'Missing statuses, with a done status',
  args: {
    loadProjectTracker: linear(
      linearTracker({
        factory: {
          ...linearFactory,
          done: 'Shipped',
          states: {
            ...linearFactory.states,
            needs_spec: 'Spec',
            blocked: null,
          },
        },
      }),
    ),
    loadTrackerOptions: fn(
      optionsLoaderOf({ status: 'ok', states: teamStates }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await shows(
      canvasElement,
      'Add these statuses to the Linear team ENG, or change docs/agents/factory.yml.',
    );
    const marked = canvas
      .getAllByRole('listitem')
      .filter((item) => item.textContent.endsWith('Missing in ENG'));
    await expect(marked.map((item) => item.textContent)).toEqual([
      'Needs spec → Spec · Missing in ENG',
      'Blocked → Not set · Missing in ENG',
      'Done → Shipped · Missing in ENG',
    ]);
  },
};

export const OptionsFailing: Story = {
  name: 'The options call failing',
  args: {
    loadProjectTracker: linear(),
    loadTrackerOptions: fn(
      optionsLoaderOf({
        status: 'failed',
        message: 'Linear refused this API key.',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await shows(
      canvasElement,
      'Could not check the statuses with Linear: Linear refused this API key.',
    );
    await expect(canvas.queryByText(/Missing in/)).toBeNull();
    await expect(canvas.queryByText(/^Add these statuses/)).toBeNull();
  },
};
