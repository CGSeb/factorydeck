import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { ModelFields } from './AutomationModel.tsx';
import { chooseOption } from './components/select-test.ts';

const meta = {
  component: ModelFields,
  args: {
    id: 'model',
    agent: 'claude-code',
    model: '',
    modelName: '',
    effort: '',
    errors: {},
    inputs: { model: null, modelName: { current: null }, effort: null },
    onModel: fn(),
    onModelName: fn(),
    onEffort: fn(),
  },
} satisfies Meta<typeof ModelFields>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AgentDefault: Story = {
  name: 'Model fields: both on Agent default',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Model')).toHaveTextContent(
      'Agent default',
    );
    await expect(canvas.queryByLabelText('Model name')).toBeNull();
    await chooseOption(canvas.getByLabelText('Effort'), 'max');
    await expect(args.onEffort).toHaveBeenCalledWith('max');
  },
};

export const OtherRefused: Story = {
  name: 'Model fields: Other… with a refused name',
  args: {
    model: ':other',
    modelName: 'claude opus',
    effort: 'low',
    errors: { modelName: 'Use a model name, like claude-opus-5-5.' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Model')).toHaveTextContent('Other…');
    await expect(
      canvas.getByLabelText('Model name'),
    ).toHaveAccessibleDescription(
      "A full model name the project's agent accepts, like claude-opus-5-5. Use a model name, like claude-opus-5-5.",
    );
  },
};

export const EffortRefused: Story = {
  name: 'Model fields: a refusal under Effort',
  args: {
    errors: { effort: 'Effort must be low, medium, high, xhigh, max or null' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Effort')).toHaveAccessibleDescription(
      'Effort must be low, medium, high, xhigh, max or null',
    );
  },
};
