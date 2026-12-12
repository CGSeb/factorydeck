import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, userEvent, within } from 'storybook/test';
import { chooseOption } from './components/select-test.ts';
import { App } from './App.tsx';
import { loaders } from './app-fixtures.ts';
import { factoryLoaderOf, factoryResponse } from './factory-fixtures.ts';
import { optionsOf } from './project-fixtures.ts';
import { ENDED_GROUPS_OPEN, withGroupFolds } from './features-story.ts';
import { titled } from './row-title.ts';

const meta = {
  component: App,
  decorators: [
    (Story, { parameters }) => (
      <MemoryRouter
        initialEntries={[
          typeof parameters['entry'] === 'string' ? parameters['entry'] : '/',
        ]}
      >
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof App>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Home: Story = {
  args: loaders,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('link', { name: 'Overview' }),
    ).toHaveAttribute('aria-current', 'page');
    await canvas.findByRole('group', { name: 'Issues by stage' });
    await expect(
      canvas.getByRole('button', { name: 'Last 7 days' }),
    ).toHaveAttribute('aria-pressed', 'true');
  },
};

export const Sessions: Story = {
  args: loaders,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Sessions' }));
    await expect(
      canvas.getByRole('link', { name: 'Sessions' }),
    ).toHaveAttribute('aria-current', 'page');
    await canvas.findByText('3 sessions');
    await userEvent.click(
      canvas.getByRole('link', { name: 'Add the export button' }),
    );
    await canvas.findByRole('heading', {
      level: 1,
      name: 'Add the export button',
    });
    await expect(
      canvas.getByText('Find the export code', { selector: 'strong' }),
    ).toBeVisible();
  },
};

export const Skills: Story = {
  args: loaders,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sections = within(
      canvas.getByRole('navigation', { name: 'Sections' }),
    );
    await expect(sections.queryByRole('link', { name: 'Skills' })).toBeNull();
    await expect(sections.queryByRole('link', { name: 'Roles' })).toBeNull();
    await userEvent.click(sections.getByRole('link', { name: 'Stats' }));
    const views = within(
      await canvas.findByRole('navigation', { name: 'Stats views' }),
    );
    await userEvent.click(views.getByRole('link', { name: 'Skills' }));
    await expect(views.getByRole('link', { name: 'Skills' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await userEvent.click(
      await canvas.findByRole('link', { name: 'kit:write-spec' }),
    );
    await canvas.findByRole('heading', { name: 'kit:write-spec' });
    await expect(canvas.getByText('Launches per day')).toBeVisible();
    await expect(sections.getByRole('link', { name: 'Stats' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await userEvent.click(canvas.getByRole('link', { name: '← Skills' }));
    await canvas.findByRole('table', { name: 'Skills' });
  },
};

export const Stats: Story = {
  args: loaders,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sections = within(
      canvas.getByRole('navigation', { name: 'Sections' }),
    );
    await userEvent.click(sections.getByRole('link', { name: 'Stats' }));
    await expect(sections.getByRole('link', { name: 'Stats' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await canvas.findByRole('heading', { level: 1, name: 'Stats' });
    await expect(
      await canvas.findByRole('heading', { name: 'Autonomy' }),
    ).toBeVisible();
    await expect(
      await canvas.findByRole('heading', { name: 'Flow and cost' }),
    ).toBeVisible();
  },
};

export const Frictions: Story = {
  args: loaders,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sections = within(
      canvas.getByRole('navigation', { name: 'Sections' }),
    );
    await userEvent.click(sections.getByRole('link', { name: 'Frictions' }));
    await expect(
      sections.getByRole('link', { name: 'Frictions' }),
    ).toHaveAttribute('aria-current', 'page');
    await canvas.findByRole('heading', { level: 1, name: 'Frictions' });
    await expect(
      await canvas.findByRole('heading', {
        name: 'Frictions per 100 API calls, by day',
      }),
    ).toBeVisible();
  },
};

export const OldRolesAddress: Story = {
  name: 'The old Roles address opens Stats',
  args: loaders,
  parameters: { entry: '/roles?period=30d' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sections = within(
      canvas.getByRole('navigation', { name: 'Sections' }),
    );
    await canvas.findByRole('heading', { level: 1, name: 'Stats' });
    await expect(sections.getByRole('link', { name: 'Stats' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const views = within(
      canvas.getByRole('navigation', { name: 'Stats views' }),
    );
    await expect(views.getByRole('link', { name: 'Delivery' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(
      canvas.getByRole('button', { name: 'Last 30 days' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      await canvas.findByRole('heading', { name: 'Autonomy' }),
    ).toBeVisible();
  },
};

export const Features: Story = {
  decorators: [withGroupFolds(ENDED_GROUPS_OPEN)],
  args: loaders,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const links = canvas.getAllByRole('link').map((link) => link.textContent);
    await expect(links.slice(0, 2)).toEqual(['Overview', 'Features']);
    await userEvent.click(canvas.getByRole('link', { name: 'Features' }));
    await expect(
      canvas.getByRole('link', { name: 'Features' }),
    ).toHaveAttribute('aria-current', 'page');
    await userEvent.click(
      await canvas.findByRole('link', { name: 'Export button (#52)' }),
    );
    await canvas.findByRole('heading', { name: 'Export button (#52)' });
    await expect(
      canvas.getByRole('link', { name: 'Export button' }),
    ).toHaveAttribute(
      'href',
      'https://github.com/example-org/example-app/issues/52',
    );
  },
};

export const NoSessionYet: Story = {
  args: {
    ...loaders,
    loadFactory: factoryLoaderOf(factoryResponse(false)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const section of [
      'Overview',
      'Features',
      'Stats',
      'Frictions',
      'Sessions',
    ]) {
      await userEvent.click(canvas.getByRole('link', { name: section }));
      await expect(await canvas.findByText('No project yet')).toBeVisible();
      await expect(canvas.queryByRole('table')).toBeNull();
    }
  },
};

export const OneProjectAcrossPages: Story = {
  decorators: [withGroupFolds(ENDED_GROUPS_OPEN)],
  args: {
    ...loaders,
    loadFactory: factoryLoaderOf(
      factoryResponse(
        true,
        optionsOf(['/home/dev/example-app', '/home/dev/example-lib']),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('~$48.27');
    await chooseOption(
      await canvas.findByRole('combobox', { name: 'Project' }),
      '/home/dev/example-app',
    );
    await userEvent.click(canvas.getByRole('link', { name: 'Sessions' }));
    await canvas.findByText('1 session');
    await expect(
      canvas.getByRole('combobox', { name: 'Project' }),
    ).toHaveAttribute('data-value', '/home/dev/example-app');
    await expect(
      canvas.getByRole('link', { name: 'Add the export button' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(
        /\?project=%2Fhome%2Fdev%2Fexample-app&period=\w+$/,
      ),
    );
    await userEvent.click(canvas.getByRole('link', { name: 'Features' }));
    await canvas.findByRole('rowheader', {
      name: titled('Export button (#52)'),
    });
    await expect(
      canvas.queryByRole('columnheader', { name: 'Project' }),
    ).toBeNull();
    await expect(
      canvas.getByRole('combobox', { name: 'Project' }),
    ).toHaveAttribute('data-value', '/home/dev/example-app');
  },
};
