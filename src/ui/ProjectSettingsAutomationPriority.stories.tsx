import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { SaveAutomation } from './automation-api.ts';
import {
  SETTINGS_PATH,
  automationServer,
  withAutomation,
} from './automation-story.ts';
import { pendingSave } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import { memoryDataRouter } from './story-router.ts';

const meta = {
  component: ProjectSettingsPage,
  args: {
    ...automationServer(withAutomation({})),
    saveProject: pendingSave(),
  },
  decorators: [
    (Story) =>
      memoryDataRouter(`${SETTINGS_PATH}/automation`, [
        { path: '/projects/:slug/*', element: <Story /> },
        { path: '/projects', element: <p>Project list</p> },
      ]),
  ],
} satisfies Meta<typeof ProjectSettingsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function section(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole('heading', { level: 2, name: 'Automation' });
  return canvas;
}

const PRIORITY_REFUSED =
  'Priority labels must be at most 10 labels of 1 to 50 characters';

const ELEVEN = Array.from({ length: 11 }, (_, i) => `P${String(i)}`);

export const PriorityLabelsSaved: Story = {
  name: 'Automation: Priority labels saved in their order and letter case',
  args: (() => {
    const server = automationServer(withAutomation({}));
    return { ...server, saveAutomation: fn(server.saveAutomation) };
  })(),
  play: async ({ canvasElement, args }) => {
    const canvas = await section(canvasElement);
    const priority = canvas.getByLabelText('Priority labels');
    await userEvent.type(priority, ' P0,needs fix ,, p0, P1');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Save automation' }),
    );
    await expect(await canvas.findByText('Saved')).toBeVisible();
    await expect(args.saveAutomation).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ priorityLabels: ['P0', 'needs fix', 'P1'] }),
    );
    await expect(priority).toHaveValue('P0, needs fix, P1');
    await userEvent.clear(priority);
    await userEvent.type(priority, 'p0, needs fix, P1');
    await expect(
      canvas.getByRole('button', { name: 'Save automation' }),
    ).toBeEnabled();
  },
};

export const PriorityLabelsRefused: Story = {
  name: 'Automation: more than 10 priority labels are refused under the field',
  args: {
    saveAutomation: fn<SaveAutomation>((_, settings) =>
      Promise.resolve(
        settings.priorityLabels.length > 10
          ? {
              status: 'invalid',
              field: 'priorityLabels',
              message: PRIORITY_REFUSED,
            }
          : { status: 'failed', message: 'Unexpected' },
      ),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = await section(canvasElement);
    const priority = canvas.getByLabelText('Priority labels');
    await userEvent.type(priority, ELEVEN.join(', '));
    await userEvent.click(
      canvas.getByRole('button', { name: 'Save automation' }),
    );
    await waitFor(() => expect(priority).toHaveFocus());
    await expect(args.saveAutomation).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ priorityLabels: ELEVEN }),
    );
    await expect(priority).toHaveAccessibleDescription(
      `Highest priority first, separated by commas. Ready issues with one of these labels are queued first, the others after them by title. ${PRIORITY_REFUSED}`,
    );
    await expect(priority).toHaveValue(ELEVEN.join(', '));
  },
};
