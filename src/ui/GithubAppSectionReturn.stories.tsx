import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import {
  READY_MANIFEST,
  appLoaderOf,
  appRead,
  forgetterOf,
  someApp,
  starterOf,
  unreachableRead,
} from './github-app-fixtures.ts';
import {
  GithubAppSection,
  type GithubAppSectionProps,
} from './GithubAppSection.tsx';
import { APP_NO_KEY, CREATE_APP } from './github-app-view.ts';
import { afterRefreshes } from './story-gate.ts';

function ReturnHarness(props: GithubAppSectionProps): ReactElement {
  const [returned, setReturned] = useState(props.returned);
  return (
    <GithubAppSection
      {...props}
      returned={returned}
      onDismissReturn={() => {
        props.onDismissReturn?.();
        setReturned(undefined);
      }}
    />
  );
}

const meta = {
  component: GithubAppSection,
  args: {
    loadGithubApp: appLoaderOf(appRead(null)),
    startGithubApp: starterOf(READY_MANIFEST),
    forgetGithubApp: forgetterOf({ status: 'removed' }),
    submitManifest: fn(),
    onDismissReturn: fn(),
    returned: 'created',
  },
  render: (args) => <ReturnHarness {...args} />,
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/projects#github-app']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof GithubAppSection>;

export default meta;

type Story = StoryObj<typeof meta>;

const CREATED =
  'GitHub App created. Install it on the repositories FactoryDeck should use.';

function returnLine(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-github-app-return .fd-answer');
}

export const Created: Story = {
  name: 'Back from GitHub: created, in the success colour, under the hint',
  args: { loadGithubApp: appLoaderOf(appRead(someApp)) },
  play: async ({ canvasElement }) => {
    const line = await within(canvasElement).findByText(CREATED);
    const region = line.closest('.fd-github-app-return');
    await expect(region).toHaveClass('fd-github-app-return-success');
    await expect(region).toHaveAttribute('role', 'status');
    await expect(region?.previousElementSibling).toHaveClass('fd-card-hint');
  },
};

function lineStory(returned: string, text: string): Story {
  return {
    name: `Back from GitHub: ${returned}`,
    args: { returned },
    play: async ({ canvasElement }) => {
      const line = await within(canvasElement).findByText(text);
      await expect(line.closest('.fd-github-app-return')).toHaveClass(
        'fd-github-app-return-error',
      );
    },
  };
}

export const Expired = lineStory(
  'expired',
  'The GitHub App was not saved: the link expired. Create it again.',
);

export const AlreadyConnected = lineStory(
  'exists',
  'A GitHub App is already connected. The new one was not saved: delete it on GitHub.',
);

export const Refused = lineStory(
  'refused',
  'GitHub refused to hand over the new app. Create it again.',
);

export const GithubUnreachable = lineStory(
  'unreachable',
  'Could not reach github.com. Create it again.',
);

export const NoSecretKeyOnce: Story = {
  name: 'Back from GitHub: no-secret-key, shown once in the no-key state',
  args: {
    returned: 'no-secret-key',
    loadGithubApp: appLoaderOf(appRead(null, false)),
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(APP_NO_KEY),
    ).toBeVisible();
    await expect(within(canvasElement).getAllByText(APP_NO_KEY)).toHaveLength(
      1,
    );
  },
};

export const NoSecretKeyWithKey: Story = {
  name: 'Back from GitHub: no-secret-key while the key is now set',
  args: { returned: 'no-secret-key' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByLabelText('Organization');
    await expect(returnLine(canvasElement)).toHaveTextContent(APP_NO_KEY);
    await expect(
      within(canvasElement).getByRole('button', { name: CREATE_APP }),
    ).toBeEnabled();
  },
};

export const DatabaseOnce: Story = {
  name: 'Back from GitHub: database, shown once while unreachable',
  args: { returned: 'database', loadGithubApp: appLoaderOf(unreachableRead) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(DATABASE_UNREACHABLE),
    ).toBeVisible();
    await expect(
      within(canvasElement).getAllByText(DATABASE_UNREACHABLE),
    ).toHaveLength(1);
  },
};

export const DatabaseLine: Story = {
  name: 'Back from GitHub: database, once the database answers',
  args: { returned: 'database' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByLabelText('Organization');
    await expect(returnLine(canvasElement)).toHaveTextContent(
      DATABASE_UNREACHABLE,
    );
  },
};

export const UnknownValue: Story = {
  name: 'Back from GitHub: any other value shows nothing',
  args: { returned: 'something-else' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByLabelText('Organization');
    await expect(returnLine(canvasElement)).toBeNull();
    await expect(
      canvasElement.querySelector('.fd-github-app-return'),
    ).toHaveAttribute('role', 'status');
  },
};

export const GoesOnEdit: Story = {
  name: 'The line goes at the next edit of Organization',
  args: { returned: 'expired' },
  play: async ({ canvasElement, args }) => {
    const field = await within(canvasElement).findByLabelText('Organization');
    await expect(returnLine(canvasElement)).not.toBeNull();
    await userEvent.type(field, 'e');
    await expect(returnLine(canvasElement)).toBeNull();
    await expect(args.onDismissReturn).toHaveBeenCalled();
  },
};

export const GoesOnSubmit: Story = {
  name: 'The line goes at the next submit of Create GitHub App',
  args: { returned: 'refused' },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole('button', { name: CREATE_APP }),
    );
    await waitFor(async () => {
      await expect(returnLine(canvasElement)).toBeNull();
    });
  },
};

export const StaysOnRefresh: Story = {
  name: 'Refreshes keep the line',
  args: {
    returned: 'expired',
    loadGithubApp: fn(appLoaderOf(appRead(null, true, 0.05))),
    onDismissReturn: fn(),
  },
  render: (args) => <ReturnHarness {...args} />,
  play: async ({ canvasElement, args }) => {
    await within(canvasElement).findByLabelText('Organization');
    await afterRefreshes([args.loadGithubApp]);
    await expect(returnLine(canvasElement)).not.toBeNull();
  },
};
