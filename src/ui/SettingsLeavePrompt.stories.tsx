import type { Meta, StoryObj } from '@storybook/react-vite';
import { Link } from 'react-router';
import { expect, userEvent, within } from 'storybook/test';
import { SettingsLeavePrompt } from './SettingsLeavePrompt.tsx';
import { memoryDataRouter } from './story-router.ts';

const meta = {
  component: SettingsLeavePrompt,
  args: { unsaved: {} },
  decorators: [
    (Story) =>
      memoryDataRouter('/projects/atlas', [
        {
          path: '/projects/atlas',
          element: (
            <>
              <Link to="/projects">Projects</Link>
              <Story />
            </>
          ),
        },
        { path: '/projects', element: <p>Project list</p> },
      ]),
  ],
} satisfies Meta<typeof SettingsLeavePrompt>;

export default meta;

type Story = StoryObj<typeof meta>;

export const NoChange: Story = {
  name: 'No unsaved change: leaving asks nothing',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Projects' }));
    await expect(await canvas.findByText('Project list')).toBeVisible();
  },
};

export const UnsavedToken: Story = {
  name: 'Unsaved token: Leave without saving the token?',
  args: { unsaved: { gitHost: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Projects' }));
    const dialog = within(
      await canvas.findByRole('dialog', {
        name: 'Leave without saving the token?',
      }),
    );
    await expect(dialog.getByRole('button', { name: 'Stay' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Leave' })).toBeVisible();
  },
};

export const UnsavedRules: Story = {
  name: 'Unsaved rules, with or without a token: Leave without saving the rules?',
  args: { unsaved: { rules: true, gitHost: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Projects' }));
    await expect(
      await canvas.findByRole('dialog', {
        name: 'Leave without saving the rules?',
      }),
    ).toBeVisible();
  },
};

export const UnsavedAutomation: Story = {
  name: 'Unsaved automation, with or without a token: Leave without saving the automation?',
  args: { unsaved: { automation: true, gitHost: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Projects' }));
    const dialog = within(
      await canvas.findByRole('dialog', {
        name: 'Leave without saving the automation?',
      }),
    );
    await expect(
      dialog.getByText('Your changes to the automation are lost.'),
    ).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: 'Leave' }));
    await expect(await canvas.findByText('Project list')).toBeVisible();
  },
};

export const UnsavedRulesAndAutomation: Story = {
  name: 'Unsaved rules and automation: the rules question',
  args: { unsaved: { workItemRules: true, automation: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Projects' }));
    await expect(
      await canvas.findByRole('dialog', {
        name: 'Leave without saving the rules?',
      }),
    ).toBeVisible();
  },
};

export const UnsavedTracker: Story = {
  name: 'Unsaved issue tracker, with or without a token: the issue tracker question',
  args: { unsaved: { tracker: true, gitHost: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Projects' }));
    const dialog = within(
      await canvas.findByRole('dialog', {
        name: 'Leave without saving the issue tracker?',
      }),
    );
    await expect(
      dialog.getByText('Your changes to the issue tracker are lost.'),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Stay' })).toHaveFocus();
    await userEvent.click(dialog.getByRole('button', { name: 'Stay' }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};

export const UnsavedAutomationAndTracker: Story = {
  name: 'Unsaved automation and issue tracker: the automation question',
  args: { unsaved: { automation: true, tracker: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Projects' }));
    await expect(
      await canvas.findByRole('dialog', {
        name: 'Leave without saving the automation?',
      }),
    ).toBeVisible();
  },
};
