import type { Meta, StoryObj } from '@storybook/react-vite';
import { chooseOption, optionTexts } from './components/select-test.ts';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  SETTINGS_PATH,
  automationServer,
  pendingAutomation,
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

function save(canvasElement: HTMLElement): Promise<void> {
  return userEvent.click(
    within(canvasElement).getByRole('button', { name: 'Save automation' }),
  );
}

export const AgentDefault: Story = {
  name: 'Model and effort: both on Agent default, with the aliases of Claude Code',
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    const model = canvas.getByLabelText('Model');
    await expect(model).toHaveTextContent('Agent default');
    await expect(canvas.getByLabelText('Effort')).toHaveTextContent(
      'Agent default',
    );
    await expect(canvas.queryByLabelText('Model name')).toBeNull();
    await expect(await optionTexts(model)).toEqual([
      'Agent default',
      'opus',
      'sonnet',
      'haiku',
      'Other…',
    ]);
    await expect(await optionTexts(canvas.getByLabelText('Effort'))).toEqual([
      'Agent default',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
    ]);
  },
};

export const AliasWithEffort: Story = {
  name: 'Model and effort: an alias with an effort, saved',
  args: (() => {
    const server = automationServer(withAutomation({}));
    return { ...server, saveAutomation: fn(server.saveAutomation) };
  })(),
  play: async ({ canvasElement, args }) => {
    const canvas = await section(canvasElement);
    await chooseOption(canvas.getByLabelText('Model'), 'opus');
    await chooseOption(canvas.getByLabelText('Effort'), 'medium');
    await save(canvasElement);
    await expect(await canvas.findByText('Saved')).toBeVisible();
    await expect(args.saveAutomation).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ model: 'opus', effort: 'medium' }),
    );
    await expect(canvas.getByLabelText('Model')).toHaveTextContent('opus');
    await expect(canvas.getByLabelText('Effort')).toHaveTextContent('medium');
  },
};

export const OtherWithFullName: Story = {
  name: 'Model and effort: a saved full name shows as Other… with its name',
  args: automationServer(
    withAutomation({ model: 'claude-opus-5-5', effort: 'high' }),
  ),
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await expect(canvas.getByLabelText('Model')).toHaveTextContent('Other…');
    const name = canvas.getByLabelText('Model name');
    await expect(name).toHaveValue('claude-opus-5-5');
    await expect(name).toHaveAccessibleDescription(
      "A full model name the project's agent accepts, like claude-opus-5-5.",
    );
    await expect(canvas.getByLabelText('Effort')).toHaveTextContent('high');
    await userEvent.type(name, '  ');
    await expect(
      canvas.getByRole('button', { name: 'Save automation' }),
    ).toBeDisabled();
  },
};

export const EmptyNameRefused: Story = {
  name: 'Model and effort: Other… with an empty name is refused',
  args: { saveAutomation: fn(pendingAutomation()) },
  play: async ({ canvasElement, args }) => {
    const canvas = await section(canvasElement);
    await chooseOption(canvas.getByLabelText('Model'), 'Other…');
    const name = canvas.getByLabelText('Model name');
    await expect(name).toHaveFocus();
    await userEvent.click(canvas.getByLabelText('Runner labels'));
    await save(canvasElement);
    await expect(name).toHaveFocus();
    await expect(name).toHaveAccessibleDescription(
      "A full model name the project's agent accepts, like claude-opus-5-5. Type a model name, or choose Agent default.",
    );
    await expect(args.saveAutomation).not.toHaveBeenCalled();
  },
};

export const TypedAliasStoredAsAlias: Story = {
  name: 'Model and effort: a typed alias in capitals comes back selected',
  args: automationServer(withAutomation({ model: 'claude-opus-5-5' })),
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    const name = canvas.getByLabelText('Model name');
    await userEvent.clear(name);
    await userEvent.type(name, 'OPUS');
    await save(canvasElement);
    await expect(await canvas.findByText('Saved')).toBeVisible();
    await expect(canvas.getByLabelText('Model')).toHaveTextContent('opus');
    await expect(canvas.queryByLabelText('Model name')).toBeNull();
  },
};

export const OtherDropsName: Story = {
  name: 'Model and effort: another option hides Model name and drops the name',
  args: automationServer(withAutomation({ model: 'claude-opus-5-5' })),
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await chooseOption(canvas.getByLabelText('Model'), 'sonnet');
    await expect(canvas.queryByLabelText('Model name')).toBeNull();
    await chooseOption(canvas.getByLabelText('Model'), 'Other…');
    await expect(canvas.getByLabelText('Model name')).toHaveValue('');
  },
};

export const OtherAgent: Story = {
  name: 'Model and effort: another agent has no aliases',
  args: automationServer(withAutomation({ agent: 'codex', model: 'opus' })),
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    const model = canvas.getByLabelText('Model');
    await expect(model).toHaveTextContent('Other…');
    await expect(canvas.getByLabelText('Model name')).toHaveValue('opus');
    await expect(await optionTexts(model)).toEqual(['Agent default', 'Other…']);
  },
};

export const LeaveAsks: Story = {
  name: 'Model and effort: a change asks before leaving',
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await chooseOption(canvas.getByLabelText('Effort'), 'low');
    await userEvent.click(canvas.getByRole('link', { name: '← Projects' }));
    await expect(
      await canvas.findByRole('dialog', {
        name: 'Leave without saving the automation?',
      }),
    ).toBeVisible();
  },
};
