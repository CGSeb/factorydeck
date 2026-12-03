import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Markdown } from './Markdown.tsx';

const RICH = [
  '# Open questions',
  '',
  'The builder needs **two** answers before it goes on.',
  'A single line break stays a break.',
  '',
  '## Export',
  '',
  '1. Include archived rows? See the [export spec](https://example.com/specs/export).',
  '2. Date format: `YYYY-MM-DD` or the locale one?',
  '',
  '- [x] Columns agreed',
  '- [ ] Archived rows',
  '',
  '| Option | Effect |',
  '| ------ | ------ |',
  '| yes | every row, archived ones included, in a file that can grow large |',
  '| no | only the rows on the board |',
  '',
  '```',
  'pnpm export --format csv --include-archived=false --out ./a-very-long-file-name-that-does-not-break-anywhere.csv',
  '```',
  '',
  '[![Build badge](https://example.com/badge.svg)](https://example.com/ci)',
  '',
  '![Board screenshot](https://example.com/board.png)',
].join('\n');

const RAW_HTML = [
  'Keep <NNN> and <b>bold</b> as typed.',
  '',
  '<script>window.ran = true</script>',
  '',
  '[A script link](javascript:alert(1)) and [a relative one](/jobs/3).',
].join('\n');

const meta = {
  component: Markdown,
  decorators: [
    (Story) => (
      <div style={{ background: 'var(--fd-surface)', padding: 24 }}>
        <Story />
      </div>
    ),
  ],
  args: { source: RICH, blockLevel: 2 },
} satisfies Meta<typeof Markdown>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Rich: Story = {
  name: 'Headings, links, task list, table and code',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 3, name: 'Open questions' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('heading', { level: 4, name: 'Export' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: 'export spec' }),
    ).toHaveAttribute('rel', 'noreferrer');
    await expect(
      canvas.getByRole('link', { name: 'Board screenshot' }),
    ).toHaveAttribute('href', 'https://example.com/board.png');
    await expect(
      canvas.getByRole('link', { name: 'Build badge' }),
    ).toHaveAttribute('href', 'https://example.com/ci');
    await expect(canvas.getByRole('region', { name: 'Table' })).toBeVisible();
    await expect(canvas.queryByRole('checkbox')).toBeNull();
    await expect(canvas.queryByRole('img')).toBeNull();
  },
};

export const RawHtml: Story = {
  name: 'Raw HTML and unsafe links as text',
  args: { source: RAW_HTML },
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent(
      'Keep <NNN> and <b>bold</b> as typed.',
    );
    await expect(canvasElement.querySelector('b, script')).toBeNull();
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
  },
};

export const SeveralTables: Story = {
  name: 'Several tables',
  args: {
    source: '| a |\n| - |\n| 1 |\n\nBetween.\n\n| b |\n| - |\n| 2 |',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('region', { name: 'Table 1' })).toBeVisible();
    await expect(canvas.getByRole('region', { name: 'Table 2' })).toBeVisible();
  },
};
