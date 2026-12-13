import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import {
  MANIFEST_ACTION,
  MANIFEST_TEXT,
  READY_MANIFEST,
  appLoaderOf,
  appRead,
  forgetterOf,
  pendingAppLoad,
  pendingStart,
  someApp,
  starterOf,
  unreachableRead,
} from './github-app-fixtures.ts';
import { GithubAppSection } from './GithubAppSection.tsx';
import {
  APP_NO_KEY,
  CREATE_APP,
  GITHUB_APP_HINT,
  ORGANIZATION_HINT,
} from './github-app-view.ts';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';

const meta = {
  component: GithubAppSection,
  args: {
    loadGithubApp: appLoaderOf(appRead(null)),
    startGithubApp: starterOf(READY_MANIFEST),
    forgetGithubApp: fn(forgetterOf({ status: 'removed' })),
    submitManifest: fn(),
    onChanged: fn(),
    onDismissReturn: fn(),
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/projects']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof GithubAppSection>;

export default meta;

type Story = StoryObj<typeof meta>;

async function organization(canvasElement: HTMLElement): Promise<HTMLElement> {
  return within(canvasElement).findByLabelText('Organization');
}

function createButton(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('button', { name: CREATE_APP });
}

export const Loading: Story = {
  name: 'Loading: title, hint and Loading…',
  args: { loadGithubApp: pendingAppLoad() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'GitHub App' }),
    ).toBeVisible();
    await expect(canvas.getByText(GITHUB_APP_HINT)).toBeVisible();
    await expect(canvas.getByText('Loading…')).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

export const NoApp: Story = {
  name: 'No app: Organization and Create GitHub App',
  play: async ({ canvasElement }) => {
    const field = await organization(canvasElement);
    await expect(field).toHaveValue('');
    await expect(field).toHaveAccessibleDescription(ORGANIZATION_HINT);
    await expect(createButton(canvasElement)).toBeEnabled();
  },
};

export const Create: Story = {
  name: 'Create: Enter posts the manifest form, the button comes back',
  args: { startGithubApp: fn(starterOf(READY_MANIFEST)) },
  play: async ({ canvasElement, args }) => {
    const field = await organization(canvasElement);
    await userEvent.type(field, ' example-org {Enter}');
    await waitFor(async () => {
      await expect(args.submitManifest).toHaveBeenCalledWith(
        MANIFEST_ACTION,
        MANIFEST_TEXT,
      );
    });
    await expect(args.startGithubApp).toHaveBeenCalledWith(' example-org ');
    await expect(createButton(canvasElement)).toBeEnabled();
    await expect(field).toHaveValue(' example-org ');
  },
};

export const Preparing: Story = {
  name: 'Preparing: the button is disabled, the field stays enabled',
  args: { startGithubApp: pendingStart() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: CREATE_APP }),
    );
    await expect(
      await canvas.findByRole('button', { name: 'Preparing…' }),
    ).toBeDisabled();
    await expect(canvas.getByLabelText('Organization')).toBeEnabled();
  },
};

export const Invalid: Story = {
  name: 'A 400: its message under Organization, which takes the focus',
  args: {
    startGithubApp: starterOf({
      status: 'invalid',
      message: 'Organization is not a GitHub account name',
    }),
  },
  play: async ({ canvasElement, args }) => {
    const field = await organization(canvasElement);
    await userEvent.type(field, 'not an account');
    await userEvent.click(createButton(canvasElement));
    await waitFor(async () => {
      await expect(field).toHaveAccessibleDescription(
        `${ORGANIZATION_HINT} Organization is not a GitHub account name`,
      );
    });
    await expect(field).toHaveFocus();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(args.submitManifest).not.toHaveBeenCalled();
  },
};

const existsGate = storyGate();

export const Exists: Story = {
  name: 'A 409: nothing shows and the app is read again',
  args: {
    loadGithubApp: fn(
      heldAfterFirst(existsGate, (call) =>
        appRead(call === 1 ? null : someApp),
      ),
    ),
    startGithubApp: starterOf({ status: 'exists' }),
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      await within(canvasElement).findByRole('button', { name: CREATE_APP }),
    );
    await waitFor(async () => {
      await expect(args.loadGithubApp).toHaveBeenCalledTimes(2);
    });
    await expect(canvasElement.querySelector('[role="alert"] span')).toBeNull();
    existsGate.open();
    await expect(
      await within(canvasElement).findByRole('link', {
        name: `${someApp.name} (opens in a new tab)`,
      }),
    ).toBeVisible();
  },
};

export const NoSecretKey: Story = {
  name: 'No secret key: the line shows and the button is disabled',
  args: { loadGithubApp: appLoaderOf(appRead(null, false)) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(APP_NO_KEY),
    ).toBeVisible();
    await expect(createButton(canvasElement)).toBeDisabled();
    await expect(
      within(canvasElement).getByLabelText('Organization'),
    ).toBeEnabled();
  },
};

export const KeyRefused: Story = {
  name: 'The 503 of the key: switches to the no-key state',
  args: { startGithubApp: starterOf({ status: 'no-key' }) },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole('button', { name: CREATE_APP }),
    );
    await expect(
      await within(canvasElement).findByText(APP_NO_KEY),
    ).toBeVisible();
    await expect(createButton(canvasElement)).toBeDisabled();
  },
};

export const DatabaseFailure: Story = {
  name: 'Database 503 on create: under the button',
  args: {
    startGithubApp: starterOf({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    }),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole('button', { name: CREATE_APP }),
    );
    await expect(
      await within(canvasElement).findByText(DATABASE_UNREACHABLE),
    ).toBeVisible();
  },
};

export const ServerFailure: Story = {
  name: 'Any other failure on create: Could not reach the server',
  args: {
    startGithubApp: starterOf({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    }),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole('button', { name: CREATE_APP }),
    );
    await expect(
      await within(canvasElement).findByText(SERVER_UNREACHABLE),
    ).toBeVisible();
  },
};

export const Unreachable: Story = {
  name: 'Database unreachable',
  args: { loadGithubApp: appLoaderOf(unreachableRead) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(DATABASE_UNREACHABLE),
    ).toBeVisible();
    await expect(within(canvasElement).queryByRole('button')).toBeNull();
  },
};

export const RefreshKeepsOrganization: Story = {
  name: 'Refresh: a typed organization stays',
  args: { loadGithubApp: fn(appLoaderOf(appRead(null, true, 0.05))) },
  play: async ({ canvasElement, args }) => {
    const field = await organization(canvasElement);
    await userEvent.type(field, 'example-org');
    await afterRefreshes([args.loadGithubApp]);
    await expect(field).toHaveValue('example-org');
  },
};
