import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { chooseOption } from './components/select-test.ts';
import { GitHostSection } from './GitHostSection.tsx';
import type {
  GitHostKind,
  SaveToken,
  SaveTokenOutcome,
  WriteAccess,
} from './git-host-token-api.ts';
import {
  githubWithToken,
  selfHostedWithToken,
  tokenRemoverOf,
  tokenSaverOf,
} from './git-host-token-fixtures.ts';
import { GitHostHarness, saveTyped } from './git-host-story.ts';
import { readOnlyWarning } from './git-host-view.ts';

const CHECKED = 'Token checked: main has docs/agents/factory.yml.';

function saved(
  writeAccess: WriteAccess | undefined,
  gitHost: GitHostKind = 'github',
): SaveTokenOutcome {
  return {
    status: 'saved',
    token: {
      gitHost,
      tokenSet: true,
      tokenSetAt: '2026-03-12T09:30:00Z',
      tokenSetBy: { name: 'Grace' },
    },
    defaultBranch: 'main',
    ...(writeAccess === undefined ? {} : { writeAccess }),
  };
}

const meta = {
  component: GitHostSection,
  args: {
    project: githubWithToken,
    secretKey: true,
    saveToken: fn(tokenSaverOf(saved('no'))),
    removeToken: fn(tokenRemoverOf({ status: 'removed' })),
    onSaved: fn(),
  },
  render: (args) => <GitHostHarness {...args} />,
} satisfies Meta<typeof GitHostSection>;

export default meta;

type Story = StoryObj<typeof meta>;

async function checkedStatus(canvasElement: HTMLElement): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  const checked = await canvas.findByText(CHECKED);
  const status = checked.closest('[role="status"]');
  if (!(status instanceof HTMLElement)) throw new Error('No live region');
  return status;
}

async function expectWarning(
  canvasElement: HTMLElement,
  warning: string,
): Promise<HTMLElement> {
  const status = await checkedStatus(canvasElement);
  const line = within(status).getByText(warning);
  await expect(line.tagName).toBe('P');
  await expect(line).toHaveClass('fd-tracker-warning');
  await expect(line.closest('.fd-git-host-actions')).not.toBeNull();
  return line;
}

export const GitHubReadOnly: Story = {
  name: 'Read-only GitHub token: saved, warning under the buttons, gone at the next edit',
  play: async ({ canvasElement, args }) => {
    await saveTyped(canvasElement, 'ghp_read');
    await expectWarning(canvasElement, readOnlyWarning('github'));
    await expect(args.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ tokenSet: true }),
    );
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Token'), 'x');
    await expect(canvas.queryByText(CHECKED)).toBeNull();
    await expect(canvas.queryByText(readOnlyWarning('github'))).toBeNull();
  },
};

export const GitLabReadOnly: Story = {
  name: 'Read-only GitLab token: api scope warning, gone when the host changes',
  args: {
    project: selfHostedWithToken,
    saveToken: fn(tokenSaverOf(saved('no', 'gitlab'))),
  },
  play: async ({ canvasElement }) => {
    await saveTyped(canvasElement, 'glpat-read');
    await expectWarning(canvasElement, readOnlyWarning('gitlab'));
    const canvas = within(canvasElement);
    await chooseOption(canvas.getByLabelText('Host'), 'github');
    await expect(canvas.queryByText(readOnlyWarning('gitlab'))).toBeNull();
    await expect(canvas.queryByText(CHECKED)).toBeNull();
  },
};

export const GoneAtRemoval: Story = {
  name: 'Read-only token: the warning goes when the token is removed',
  play: async ({ canvasElement }) => {
    await saveTyped(canvasElement, 'ghp_read');
    await expectWarning(canvasElement, readOnlyWarning('github'));
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove token' }));
    const dialog = within(await canvas.findByRole('dialog'));
    await userEvent.click(dialog.getByRole('button', { name: 'Remove token' }));
    await expect(await canvas.findByText('No token')).toBeVisible();
    await expect(canvas.queryByText(readOnlyWarning('github'))).toBeNull();
  },
};

function firstSavedThenPending(): SaveToken {
  let calls = 0;
  return () => {
    calls += 1;
    return calls === 1
      ? Promise.resolve(saved('no'))
      : new Promise<SaveTokenOutcome>(() => undefined);
  };
}

export const GoneAtSave: Story = {
  name: 'Read-only token: the warning goes when another token is saved',
  args: { saveToken: fn(firstSavedThenPending()) },
  play: async ({ canvasElement }) => {
    await saveTyped(canvasElement, 'ghp_read');
    await expectWarning(canvasElement, readOnlyWarning('github'));
    await saveTyped(canvasElement, 'ghp_next');
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: 'Checking…' }),
    ).toBeDisabled();
    await expect(canvas.queryByText(readOnlyWarning('github'))).toBeNull();
  },
};

function checkedOnly(
  writeAccess: WriteAccess | undefined,
  name: string,
): Story {
  return {
    name,
    args: { saveToken: fn(tokenSaverOf(saved(writeAccess))) },
    play: async ({ canvasElement }) => {
      await saveTyped(canvasElement, 'ghp_any');
      const status = await checkedStatus(canvasElement);
      await expect(status).toHaveTextContent(CHECKED);
      await expect(status.querySelector('p')).toBeNull();
    },
  };
}

export const CanWrite: Story = checkedOnly(
  'yes',
  'Token that can write: Token checked only',
);

export const Unknown: Story = checkedOnly(
  'unknown',
  'Write access unknown: Token checked only',
);

export const NoField: Story = checkedOnly(
  undefined,
  'No writeAccess in the answer: Token checked only',
);
