import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import type { Account } from '../../auth/types.ts';
import { GRACE, signedIn, slotOf } from './account-stories.ts';
import type { IconName } from './Icon.tsx';
import { Sidebar, type SidebarLink } from './Sidebar.tsx';
import {
  inNarrowWindow,
  openDrawer,
  withStoredFold,
} from './sidebar-stories.ts';

const SECTIONS: readonly [string, IconName, string][] = [
  ['Overview', 'overview', 'work'],
  ['Features', 'features', 'work'],
  ['Bugs', 'bugs', 'work'],
  ['Stats', 'stats', 'insight'],
  ['Frictions', 'frictions', 'insight'],
  ['Sessions', 'sessions', 'insight'],
  ['Jobs', 'jobs', 'runs'],
  ['Runners', 'runners', 'runs'],
];

const MANAGER_SECTIONS: readonly [string, IconName, string][] = [
  ['Team', 'team', 'admin'],
  ['Projects', 'project', 'admin'],
  ['Issue trackers', 'ticket', 'admin'],
];

function badgeOf(label: string): SidebarLink['badge'] {
  if (label === 'Features') return { count: 6, tone: 'neutral' };
  if (label === 'Bugs') return { count: 2, tone: 'danger' };
  if (label === 'Jobs') return { count: 2, tone: 'neutral', unit: 'running' };
  return undefined;
}

function links(manager: boolean): SidebarLink[] {
  return [...SECTIONS, ...(manager ? MANAGER_SECTIONS : [])].map(
    ([label, icon, group]) => ({
      label,
      icon,
      group,
      href: `#${label.toLowerCase().replaceAll(' ', '-')}`,
      current: label === 'Jobs',
      badge: badgeOf(label),
    }),
  );
}

const MANAGER: Account = {
  id: 1,
  email: 'sam@example.test',
  name: 'Sam Rivera',
  role: 'manager',
};

const page: Decorator = (Story) => (
  <div
    style={{ display: 'flex', minHeight: 760, background: 'var(--fd-page)' }}
  >
    <Story />
  </div>
);

function groups(canvasElement: HTMLElement): string[][] {
  const nav = within(canvasElement).getByRole('navigation', {
    name: 'Sections',
  });
  return within(nav)
    .getAllByRole('list')
    .map((list) =>
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('a')?.getAttribute('href') ?? ''),
    );
}

async function expectGroups(
  canvasElement: HTMLElement,
  manager: boolean,
): Promise<void> {
  const expected = [
    ['#overview', '#features', '#bugs'],
    ['#stats', '#frictions', '#sessions'],
    ['#jobs', '#runners'],
    ...(manager ? [['#team', '#projects', '#issue-trackers']] : []),
  ];
  await expect(groups(canvasElement)).toEqual(expected);
}

async function expectCurrentBadge(canvasElement: HTMLElement): Promise<void> {
  const current = within(canvasElement).getByRole('link', {
    name: 'Jobs, 2 running',
  });
  await expect(current).toHaveAttribute('aria-current', 'page');
  await expect(current.querySelector('[data-tone]')).toHaveAttribute(
    'data-tone',
    'neutral',
  );
}

const meta = {
  component: Sidebar,
  args: {
    links: links(true),
    account: slotOf(signedIn(MANAGER)),
  },
  parameters: { layout: 'fullscreen' },
  decorators: [page],
} satisfies Meta<typeof Sidebar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ExpandedManager: Story = {
  play: async ({ canvasElement }) => {
    await expectGroups(canvasElement, true);
    await expectCurrentBadge(canvasElement);
    const account = within(canvasElement).getByRole('button', {
      name: 'Account: Sam Rivera, Manager',
    });
    await expect(
      account.querySelector('.fd-account-initials'),
    ).toHaveTextContent('SR');
    await expect(account).toHaveTextContent('Manager');
  },
};

export const ExpandedManagerDark: Story = {
  ...ExpandedManager,
  globals: { theme: 'dark' },
};

export const ExpandedDev: Story = {
  args: { links: links(false), account: slotOf(signedIn(GRACE)) },
  play: async ({ canvasElement }) => {
    await expectGroups(canvasElement, false);
    await expectCurrentBadge(canvasElement);
    await expect(
      within(canvasElement).getByRole('button', {
        name: 'Account: Grace Hopper, Dev',
      }),
    ).toHaveTextContent('GH');
  },
};

export const ExpandedDevDark: Story = {
  ...ExpandedDev,
  globals: { theme: 'dark' },
};

export const FoldedManager: Story = {
  decorators: [withStoredFold('collapsed')],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('complementary')).toHaveAttribute(
      'data-folded',
      'true',
    );
    await expectGroups(canvasElement, true);
    await expect(
      canvas
        .getByRole('link', { name: 'Jobs, 2 running' })
        .querySelector('.fd-sidebar-pastille'),
    ).toHaveAttribute('data-tone', 'neutral');
  },
};

export const FoldedManagerDark: Story = {
  ...FoldedManager,
  globals: { theme: 'dark' },
};

export const FoldedDev: Story = {
  args: { links: links(false), account: slotOf(signedIn(GRACE)) },
  decorators: [withStoredFold('collapsed')],
  play: async ({ canvasElement }) => {
    await expectGroups(canvasElement, false);
  },
};

export const FoldedDevDark: Story = {
  ...FoldedDev,
  globals: { theme: 'dark' },
};

export const AccountLoading: Story = {
  args: { links: links(false), account: slotOf({ status: 'loading' }) },
  play: async ({ canvasElement }) => {
    await expectGroups(canvasElement, false);
    const account = within(canvasElement).getByRole('button', {
      name: 'Account',
    });
    await expect(account).toBeDisabled();
    await expect(
      account.querySelector('.fd-account-initials[data-placeholder]'),
    ).not.toBeNull();
    await expect(account.querySelectorAll('.fd-account-bar')).toHaveLength(2);
  },
};

export const AccountLoadingDark: Story = {
  ...AccountLoading,
  globals: { theme: 'dark' },
};

export const Drawer: Story = {
  decorators: [inNarrowWindow],
  play: async ({ canvasElement }) => {
    await openDrawer(canvasElement);
    const drawer = within(canvasElement).getByRole('dialog', {
      name: 'Navigation',
    });
    await expect(drawer.querySelector('.fd-sidebar')).toHaveAttribute(
      'data-folded',
      'false',
    );
    await expectGroups(drawer, true);
    await expect(
      within(drawer).getByRole('button', { name: 'Close navigation' })
        .parentElement,
    ).toHaveClass('fd-sidebar-brand');
  },
};

export const DrawerDark: Story = {
  ...Drawer,
  globals: { theme: 'dark' },
};
