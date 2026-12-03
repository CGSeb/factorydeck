// @vitest-environment happy-dom
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  KEY,
  button,
  merged,
  page,
  press,
  sendChanges,
  settle,
  shownBlock,
} from '../test/pull-request-page.tsx';
import { HEAD_MOVED, reviewFeature } from './pull-request-fixtures.ts';
import { never } from './questions-fixtures.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Merge on the pull request block', () => {
  it('merges with the head it read, and keeps the title with Merged', async () => {
    const { merges, reads } = page();
    const block = await shownBlock();
    await merged(block);
    expect(merges).toEqual([{ key: KEY, headSha: 'a1b2c3d' }]);
    expect(
      within(block).getByText(
        'Merged. The issue updates at the next collection.',
      ),
    ).not.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(block).queryAllByRole('button')).toEqual([]);
    expect(
      within(block).getByRole('link', { name: '#84 feat: Import button ↗' }),
    ).not.toBeNull();
    expect(reads).toHaveLength(1);
  });

  it('shows Merging… and disables both buttons while the merge runs', async () => {
    page({ merge: never });
    const block = await shownBlock();
    await merged(block);
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByRole<HTMLButtonElement>('button', {
        name: 'Merging…',
      }).disabled,
    ).toBe(true);
    expect(button(block, 'Merge').disabled).toBe(true);
    expect(button(block, 'Ask for changes').disabled).toBe(true);
  });

  it('closes the dialog on Cancel and gives focus back to Merge', async () => {
    const { merges } = page();
    const block = await shownBlock();
    const merge = button(block, 'Merge');
    merge.focus();
    await press(merge);
    await press(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Cancel',
      }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(merge);
    expect(merges).toEqual([]);
  });

  it('shows a 409 with Reload, which reads again and clears it', async () => {
    const { reads } = page({ merge: () => HEAD_MOVED });
    const block = await shownBlock();
    const merge = button(block, 'Merge');
    merge.focus();
    await merged(block);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(merge);
    expect(
      within(block).getByText('The pull request changed: reload it'),
    ).not.toBeNull();
    await press(button(block, 'Reload'));
    await shownBlock();
    expect(reads).toHaveLength(2);
    expect(
      within(block).queryByText('The pull request changed: reload it'),
    ).toBeNull();
  });

  it('reads again on Reload once the collected request is gone', async () => {
    const { reads } = page({
      features: [reviewFeature(), reviewFeature([])],
      merge: () => HEAD_MOVED,
    });
    const block = await shownBlock();
    await sendChanges(block);
    await settle();
    await merged(block);
    const before = reads.length;
    await press(button(block, 'Reload'));
    await shownBlock();
    expect(reads).toHaveLength(before + 1);
    expect(within(block).queryByText('Loading the pull request…')).toBeNull();
  });

  it('shows another refusal without Reload', async () => {
    page({
      merge: () => ({
        status: 'refused',
        message: 'Database unreachable. Try again in a moment.',
        reload: false,
      }),
    });
    const block = await shownBlock();
    await merged(block);
    expect(
      within(block).getByText('Database unreachable. Try again in a moment.'),
    ).not.toBeNull();
    expect(within(block).queryByRole('button', { name: 'Reload' })).toBeNull();
  });
});
