import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  ALLOWED_REPORT,
  LONG_REPORT,
  REFUSED_REPORT,
  REPORT_WITHOUT_URL,
} from './report-fixtures.ts';
import {
  OPEN_THE_COMMENT,
  SerenityReportDialog,
} from './SerenityReportDialog.tsx';

const meta = {
  title: 'Components/SerenityReportDialog',
  component: SerenityReportDialog,
  args: { report: REFUSED_REPORT, onClose: fn() },
} satisfies Meta<typeof SerenityReportDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const RefusedReport: Story = {
  name: 'Refused report',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', {
      name: 'Serenity 64/100 (threshold 80)',
    });
    await expect(dialog).toHaveAccessibleDescription(
      '#57 · 2 Mar, 14:30 · merge refused: below threshold, gates failed',
    );
    const view = within(dialog);
    const request = view.getByRole('link', { name: '#57' });
    await expect(request).toHaveAttribute(
      'href',
      'https://git.example.com/demo/pull/57',
    );
    await expect(request).toHaveAttribute('target', '_blank');
    await expect(view.getByRole('table')).toBeInTheDocument();
    await expect(view.getByRole('link', { name: 'checks' })).toHaveAttribute(
      'target',
      '_blank',
    );
    await expect(view.queryByRole('link', { name: 'notes' })).toBeNull();
    await expect(dialog).toHaveTextContent('<b>raw html</b>');
    await expect(dialog.querySelector('b')).toBeNull();
    const open = view.getByRole('link', { name: OPEN_THE_COMMENT });
    await expect(open).toHaveAttribute(
      'href',
      'https://git.example.com/demo/pull/57#issuecomment-1',
    );
    await expect(open).toHaveAttribute('target', '_blank');
    const close = view.getByRole('button', { name: 'Close' });
    await waitFor(() => expect(close).toHaveFocus());
    await userEvent.click(close);
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

export const AllowedReport: Story = {
  name: 'Allowed report',
  args: { report: ALLOWED_REPORT, onClose: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = canvas.getByRole('dialog', {
      name: 'Serenity 88/100 (threshold 80)',
    });
    await expect(dialog).toHaveAccessibleDescription(
      '#57 · 2 Mar, 15:10 · merge allowed',
    );
    await expect(
      within(dialog).getByRole('heading', {
        name: 'Serenity 88/100',
        level: 3,
      }),
    ).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

export const LongComment: Story = {
  name: 'Long comment',
  args: { report: LONG_REPORT, onClose: fn() },
  play: async ({ canvasElement, args }) => {
    const dialog = within(canvasElement).getByRole('dialog');
    const body = within(dialog).getByRole('region', { name: 'Comment' });
    await expect(body).toHaveClass('fd-report-dialog-body');
    await expect(within(body).getAllByRole('listitem')).toHaveLength(30);
    await expect(
      within(dialog).getByRole('button', { name: 'Close' }),
    ).not.toBeNull();
    const backdrop = dialog.parentElement;
    if (backdrop === null) throw new Error('No backdrop');
    await userEvent.click(backdrop);
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

export const WithoutUrl: Story = {
  name: 'Report without URL',
  args: { report: REPORT_WITHOUT_URL },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole('dialog');
    await expect(
      within(dialog).queryByRole('link', { name: OPEN_THE_COMMENT }),
    ).toBeNull();
    await expect(
      within(dialog).getByRole('button', { name: 'Close' }),
    ).toBeInTheDocument();
  },
};
