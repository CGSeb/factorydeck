// @vitest-environment happy-dom
import { cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  KEY,
  button,
  page,
  press,
  sendChanges,
  shownBlock,
} from '../test/pull-request-page.tsx';
import { featureResponse } from './feature-detail-fixtures.ts';
import type { LoadFeature } from './features-api.ts';
import { reviewFeature } from './pull-request-fixtures.ts';
import { never } from './questions-fixtures.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Ask for changes on the pull request block', () => {
  it('posts the changes, links the job, reads the pull request again and reloads the page', async () => {
    const { asks, reads, loadFeature } = page();
    const block = await shownBlock();
    await press(button(block, 'Ask for changes'));
    const area = within(block).getByRole('textbox', {
      name: 'What should change?',
    });
    expect(document.activeElement).toBe(area);
    expect(button(block, 'Send').disabled).toBe(true);
    fireEvent.change(area, { target: { value: '  ' } });
    expect(button(block, 'Send').disabled).toBe(true);
    fireEvent.change(area, { target: { value: 'Rename it.' } });
    await press(button(block, 'Send'));
    expect(asks).toEqual([{ key: KEY, comment: 'Rename it.' }]);
    expect(within(block).queryByRole('textbox')).toBeNull();
    const link = within(block).getByRole('link', { name: 'Open the job' });
    expect(link.getAttribute('href')).toBe('/jobs/180');
    expect(document.activeElement).toBe(link);
    expect(block.textContent).toContain(
      'Comment posted. A job will address it on the pull request.',
    );
    await waitFor(() => {
      expect(reads).toHaveLength(2);
    });
    expect(loadFeature).toHaveBeenCalledTimes(2);
  });

  it('shows the posted job in the header until the reload arrives', async () => {
    let release: (() => void) | undefined;
    const second = new Promise<void>((resolve) => {
      release = resolve;
    });
    let index = 0;
    const loadFeature = vi.fn<LoadFeature>(async () => {
      index += 1;
      if (index > 1) await second;
      return featureResponse(reviewFeature());
    });
    page({ loadFeature, query: '' });
    const block = await shownBlock();
    await sendChanges(block);
    const queued = document.querySelector(
      '.fd-page-header a[href="/jobs/180"]',
    );
    expect(queued?.textContent).toBe('Queued');
    expect(button(block, 'Merge').disabled).toBe(true);
    expect(button(block, 'Ask for changes').disabled).toBe(true);
    release?.();
  });

  it('keeps the text on Cancel', async () => {
    page();
    const block = await shownBlock();
    await press(button(block, 'Ask for changes'));
    fireEvent.change(
      within(block).getByRole('textbox', { name: 'What should change?' }),
      { target: { value: 'Draft text' } },
    );
    await press(button(block, 'Cancel'));
    expect(within(block).queryByRole('textbox')).toBeNull();
    await press(button(block, 'Ask for changes'));
    expect(within(block).getByRole<HTMLTextAreaElement>('textbox').value).toBe(
      'Draft text',
    );
  });

  it('disables the area and both buttons while sending', async () => {
    page({ ask: never });
    const block = await shownBlock();
    await sendChanges(block);
    expect(button(block, 'Sending…').disabled).toBe(true);
    expect(
      within(block).getByRole<HTMLTextAreaElement>('textbox').disabled,
    ).toBe(true);
    expect(button(block, 'Merge').disabled).toBe(true);
    expect(button(block, 'Ask for changes').disabled).toBe(true);
  });

  it('keeps the text and links the job of a 409', async () => {
    page({
      ask: () => ({
        status: 'refused',
        message: 'Issue #71 already has a job',
        jobId: 176,
      }),
    });
    const block = await shownBlock();
    await sendChanges(block);
    expect(within(block).getByRole('alert').textContent).toContain(
      'Issue #71 already has a job',
    );
    expect(
      within(block)
        .getByRole('link', { name: 'Open its job' })
        .getAttribute('href'),
    ).toBe('/jobs/176');
    expect(within(block).getByRole<HTMLTextAreaElement>('textbox').value).toBe(
      'Rename it.',
    );
  });

  it('empties the area when the comment is posted without a job', async () => {
    page({
      ask: () => ({
        status: 'refused',
        message:
          'Your comment is posted, but no job was queued: the database did not answer.',
        commentUrl: 'https://github.com/example-org/example-app/pull/84#c1',
      }),
    });
    const block = await shownBlock();
    await sendChanges(block);
    expect(
      within(block)
        .getByRole('link', { name: 'See your comment ↗' })
        .getAttribute('href'),
    ).toBe('https://github.com/example-org/example-app/pull/84#c1');
    expect(within(block).getByRole<HTMLTextAreaElement>('textbox').value).toBe(
      '',
    );
  });
});
