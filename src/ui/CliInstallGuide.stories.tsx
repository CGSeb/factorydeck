import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DEMO_ORIGIN } from './cli-connections-fixtures.ts';
import { CliInstallGuide } from './CliInstallGuide.tsx';
import { COPIED, COPY_FAILED } from './invite-dialog-state.ts';

const TEXTS = [
  'npm install -g factorydeck',
  `factorydeck login ${DEMO_ORIGIN}`,
  `dashboard:\n  url: ${DEMO_ORIGIN}`,
  'factorydeck hooks install',
];

const SHORT_COPIED_MS = 100;

const meta = {
  component: CliInstallGuide,
  args: { origin: DEMO_ORIGIN, copy: fn(() => Promise.resolve()) },
} satisfies Meta<typeof CliInstallGuide>;

export default meta;

type Story = StoryObj<typeof meta>;

function copyButtons(canvasElement: HTMLElement): HTMLElement[] {
  return within(canvasElement).getAllByRole('button', { name: 'Copy' });
}

export const Steps: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('region', { name: 'Connect a machine' }),
    ).toBeVisible();
    await expect(
      canvas
        .getAllByRole('listitem')
        .map((item) =>
          [...item.querySelectorAll('p')].map((line) => line.textContent),
        ),
    ).toEqual([
      ['Install the CLI (Node 22 or later):'],
      ['Log in to this instance, then approve the login in your browser:'],
      [
        'Name this instance in docs/agents/factory.yml of each project. Only the projects that have it are sent.',
        'The file is committed in the repository: one person adds the block with /setup-factory (dashboard option) and commits it; whoever clones the project afterwards has nothing to do.',
      ],
      ["Install the agents' hooks:"],
    ]);
    await expect(
      [...canvasElement.querySelectorAll('pre')].map(
        (block) => block.textContent,
      ),
    ).toEqual(TEXTS);
    await expect(canvasElement.querySelector('ol + p')).toHaveTextContent(
      'Sessions are then sent as your agent works.',
    );
    await expect(copyButtons(canvasElement)).toHaveLength(4);
  },
};

export const Copied: Story = {
  name: 'Command copied',
  play: async ({ canvasElement, args }) => {
    const buttons = copyButtons(canvasElement);
    for (const [index, button] of buttons.entries()) {
      const text = TEXTS[index] ?? '';
      await expect(button).toHaveAccessibleDescription(
        text.replaceAll(/\s+/g, ' '),
      );
      await userEvent.click(button);
      await expect(args.copy).toHaveBeenLastCalledWith(text);
      await waitFor(() => expect(button).toHaveTextContent(COPIED));
    }
    await expect(args.copy).toHaveBeenCalledTimes(TEXTS.length);
  },
};

export const CopyReset: Story = {
  name: 'Copy label back after a copy',
  args: { copiedMs: SHORT_COPIED_MS },
  play: async ({ canvasElement }) => {
    const [button] = copyButtons(canvasElement);
    if (button === undefined) throw new Error('No Copy button');
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveTextContent(COPIED));
    await waitFor(() => expect(button).toHaveTextContent('Copy'), {
      timeout: SHORT_COPIED_MS + 500,
    });
    await expect(button).toHaveAccessibleName('Copy');
  },
};

export const CopyFailed: Story = {
  name: 'Could not copy',
  args: { copy: fn(() => Promise.reject(new Error('denied'))) },
  play: async ({ canvasElement }) => {
    const button = copyButtons(canvasElement)[2];
    if (button === undefined) throw new Error('No Copy button');
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveTextContent(COPY_FAILED));
    await expect(
      canvasElement.ownerDocument.defaultView?.getSelection()?.toString(),
    ).toBe(TEXTS[2]);
  },
};
