import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { NewTokenDialog } from './NewTokenDialog.tsx';
import {
  STORY_TOKEN,
  createAnswer,
  createdToken,
  pendingCreate,
} from './runner-tokens-fixtures.ts';
import { projectsLoaderOf } from './runner-projects-fixtures.ts';
import { RUNNERS_ORIGIN } from './runners-fixtures.ts';

const meta = {
  component: NewTokenDialog,
  args: {
    create: fn(createAnswer(createdToken())),
    loadProjects: fn(projectsLoaderOf()),
    onCreated: fn(),
    onClose: fn(),
    origin: RUNNERS_ORIGIN,
    copy: fn(() => Promise.resolve()),
  },
} satisfies Meta<typeof NewTokenDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

const NAME_ERROR = 'Name must be 1 to 60 characters';
const ENV = `FACTORYDECK_URL=${RUNNERS_ORIGIN}\nFACTORYDECK_RUNNER_TOKEN=${STORY_TOKEN}`;

async function createNamed(
  canvasElement: HTMLElement,
  name: string,
): Promise<void> {
  const canvas = within(canvasElement);
  const field = canvas.getByLabelText('Name');
  await userEvent.clear(field);
  if (name !== '') await userEvent.type(field, name);
  await userEvent.click(canvas.getByRole('button', { name: 'Create' }));
}

export const NameForm: Story = {
  args: { onClose: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('dialog', { name: 'New runner token' }),
    ).toBeVisible();
    const field = canvas.getByLabelText('Name');
    await waitFor(() => expect(field).toHaveFocus());
    await expect(field).not.toHaveAttribute('maxlength');
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    await userEvent.keyboard('{Escape}');
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

export const NameTooLong: Story = {
  name: 'Name refused without a request',
  args: { create: fn(createAnswer(createdToken())) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await createNamed(canvasElement, '   ');
    await expect(canvas.getByText(NAME_ERROR)).toBeVisible();
    await expect(canvas.getByLabelText('Name')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await createNamed(canvasElement, 'x'.repeat(61));
    await expect(canvas.getByText(NAME_ERROR)).toBeVisible();
    await expect(args.create).not.toHaveBeenCalled();
  },
};

export const SixtyEmoji: Story = {
  name: 'Sixty characters counted as the server counts them',
  args: { create: fn(createAnswer(createdToken())) },
  play: async ({ canvasElement, args }) => {
    await createNamed(canvasElement, `  ${'🚀'.repeat(60)}  `);
    await expect(args.create).toHaveBeenCalledWith('🚀'.repeat(60), 'all');
  },
};

export const Creating: Story = {
  args: { create: fn(pendingCreate()), onClose: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await createNamed(canvasElement, '  build-fleet  ');
    await expect(args.create).toHaveBeenCalledWith('build-fleet', 'all');
    await expect(
      canvas.getByRole('button', { name: 'Creating…' }),
    ).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await expect(args.onClose).not.toHaveBeenCalled();
    await userEvent.click(
      canvasElement.querySelector('.fd-dialog-backdrop') ?? canvasElement,
    );
    await expect(args.onClose).not.toHaveBeenCalled();
  },
};

export const Created: Story = {
  args: {
    create: fn(createAnswer(createdToken())),
    onCreated: fn(),
    onClose: fn(),
    copy: fn(() => Promise.resolve()),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await createNamed(canvasElement, 'build-fleet-2');
    const token = await canvas.findByLabelText('Token');
    await expect(token).toHaveValue(STORY_TOKEN);
    await expect(token).toHaveAttribute('readonly');
    await expect(args.onCreated).toHaveBeenCalledTimes(1);
    await expect(
      canvas.getByText('Copy it now: it is not shown again.'),
    ).toBeVisible();
    const [copyToken, copyEnv] = canvas.getAllByRole('button', {
      name: /Copy/,
    });
    await waitFor(() => expect(copyToken).toHaveFocus());
    await userEvent.click(copyToken ?? canvasElement);
    await expect(args.copy).toHaveBeenLastCalledWith(STORY_TOKEN);
    await userEvent.click(copyEnv ?? canvasElement);
    await expect(args.copy).toHaveBeenLastCalledWith(ENV);
    await expect(canvasElement.querySelector('code')).toHaveTextContent(
      `FACTORYDECK_URL=${RUNNERS_ORIGIN}`,
    );
    await userEvent.keyboard('{Escape}');
    await userEvent.click(
      canvasElement.querySelector('.fd-dialog-backdrop') ?? canvasElement,
    );
    await expect(args.onClose).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

export const NameTaken: Story = {
  name: 'Refused: name taken (409)',
  args: {
    create: fn(
      createAnswer({
        status: 'invalid',
        message: 'A token named build-fleet already exists',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await createNamed(canvasElement, 'build-fleet');
    const field = canvas.getByLabelText('Name');
    await waitFor(() =>
      expect(field).toHaveAccessibleDescription(
        'A token named build-fleet already exists',
      ),
    );
    await expect(field).toHaveFocus();
  },
};

export const ManagersOnly: Story = {
  name: 'Refused: managers only (403)',
  args: {
    create: fn(createAnswer({ status: 'failed', message: 'Managers only' })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await createNamed(canvasElement, 'build-fleet');
    await expect(await canvas.findByText('Managers only')).toBeVisible();
    await expect(canvas.getByLabelText('Name')).toHaveAttribute(
      'aria-invalid',
      'false',
    );
  },
};

export const DatabaseUnreachable: Story = {
  name: 'Refused: database unreachable (503)',
  args: {
    create: fn(
      createAnswer({ status: 'failed', message: DATABASE_UNREACHABLE }),
    ),
  },
  play: async ({ canvasElement }) => {
    await createNamed(canvasElement, 'build-fleet');
    await expect(
      await within(canvasElement).findByText(DATABASE_UNREACHABLE),
    ).toBeVisible();
  },
};

export const NoAnswer: Story = {
  name: 'Refused: no answer',
  args: {
    create: fn(createAnswer({ status: 'failed', message: SERVER_UNREACHABLE })),
  },
  play: async ({ canvasElement }) => {
    await createNamed(canvasElement, 'build-fleet');
    await expect(
      await within(canvasElement).findByText(SERVER_UNREACHABLE),
    ).toBeVisible();
  },
};
