// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  press,
  questionsPage,
  settle,
  shownBlock,
} from '../test/questions-page.tsx';
import { featureResponse } from './feature-detail-fixtures.ts';
import type { LoadFeature } from './features-api.ts';
import { formatDateTime } from './format.ts';
import {
  SHOWN,
  needsSpecBug,
  needsSpecFeature,
  questionsComment,
} from './questions-fixtures.ts';
import { never } from './never.ts';
import { idleFeature } from './without-sessions-fixtures.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Questions block', () => {
  it('shows the questions between the header and the timeline', async () => {
    const { reads } = questionsPage();
    const block = await shownBlock();
    expect(reads).toEqual([{ project: idleFeature.project, reference: '71' }]);
    expect(
      within(block).getByRole('heading', { level: 2, name: 'Questions' }),
    ).not.toBeNull();
    expect(
      within(block).getByRole('heading', { level: 3, name: 'Open questions' }),
    ).not.toBeNull();
    const header = document.querySelector('.fd-page-header');
    const timeline = screen.getByRole('heading', { name: 'Where it stands' });
    expect(header?.compareDocumentPosition(block) ?? 0).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(block.compareDocumentPosition(timeline)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const time = block.querySelector('time');
    expect(time?.parentElement?.textContent).toBe('@example-bot · 40 min ago');
    expect(time?.getAttribute('title')).toBe(
      formatDateTime(questionsComment.createdAt),
    );
    const open = within(block).getByRole('link', { name: 'Open on GitHub ↗' });
    expect(open.getAttribute('href')).toBe(questionsComment.url);
    expect(open.getAttribute('target')).toBe('_blank');
    expect(
      within(block)
        .getByRole('link', { name: 'export spec' })
        .getAttribute('href'),
    ).toBe('https://example.com/specs/export');
    expect(
      within(block)
        .getByRole('region', { name: 'Questions comment' })
        .getAttribute('tabindex'),
    ).toBe('0');
  });

  it('names GitLab by the git host of the answer', async () => {
    questionsPage({ read: () => ({ ...SHOWN, gitHost: 'gitlab' }) });
    const block = await shownBlock();
    expect(
      within(block).getByRole('link', { name: 'Open on GitLab ↗' }),
    ).not.toBeNull();
  });

  it('shows no block and reads nothing at another stage', async () => {
    const { reads } = questionsPage({ features: [idleFeature] });
    await screen.findByRole('heading', { name: 'Where it stands' });
    await settle();
    expect(document.querySelector('#questions')).toBeNull();
    expect(reads).toEqual([]);
  });

  it('does not read the questions again on a change of period', async () => {
    const { reads, loadFeature } = questionsPage();
    await shownBlock();
    fireEvent.click(screen.getByRole('button', { name: 'Last 7 days' }));
    await waitFor(() => {
      expect(loadFeature).toHaveBeenCalledTimes(2);
    });
    await settle();
    expect(reads).toHaveLength(1);
  });

  it('reads the questions again only when a refresh brings the stage back to Needs spec', async () => {
    const sequence = [
      needsSpecFeature,
      needsSpecFeature,
      idleFeature,
      idleFeature,
      needsSpecFeature,
    ];
    let index = 0;
    const loadFeature = vi.fn<LoadFeature>(() => {
      const feature = sequence[Math.min(index, sequence.length - 1)];
      index += 1;
      return Promise.resolve({
        ...featureResponse(feature ?? needsSpecFeature),
        refreshSeconds: 0.005,
      });
    });
    const calls = questionsPage({ loadFeature, query: '' });
    await waitFor(() => {
      expect(loadFeature.mock.calls.length).toBeGreaterThan(8);
    });
    expect(calls.reads).toHaveLength(2);
    expect(document.querySelector('#questions')).not.toBeNull();
  });

  it('keeps its place with Loading the questions… while they load', async () => {
    questionsPage({ read: never });
    const block = await screen.findByText('Loading the questions…');
    expect(block.closest('#questions')).not.toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('says when the questions are not found, with the issue link and no text area', async () => {
    questionsPage({
      read: () => ({
        status: 'ok',
        questions: null,
        gitHost: null,
        tracker: null,
      }),
    });
    const text = await screen.findByText(
      'The questions were not found on the issue.',
      { exact: false },
    );
    const link = within(text).getByRole('link', { name: 'Open the issue ↗' });
    expect(link.getAttribute('href')).toBe(
      'https://github.com/example-org/example-app/issues/71',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('shows a failed read with Try again, which reads them again', async () => {
    let failing = true;
    const { reads } = questionsPage({
      read: () =>
        failing ? { status: 'failed', message: 'Bad token' } : SHOWN,
    });
    const text = await screen.findByText(
      'Could not read the questions: Bad token',
      { exact: false },
    );
    failing = false;
    await press(within(text).getByRole('button', { name: 'Try again' }));
    await shownBlock();
    expect(reads).toHaveLength(2);
  });

  it('shows no block on an older version of a bug', async () => {
    const span = {
      startedAt: '2026-11-10T09:00:00.000Z',
      endedAt: null,
      reopenedAt: null,
      count: 2,
    };
    const loadFeature = vi.fn<LoadFeature>((_key, _filters, version) =>
      Promise.resolve(
        featureResponse({
          ...needsSpecBug,
          version: { ...span, number: version ?? 2 },
        }),
      ),
    );
    const calls = questionsPage({
      loadFeature,
      kind: 'bug',
      query: '&version=1',
    });
    await screen.findByRole('heading', { name: 'Where it stands' });
    await settle();
    expect(screen.getAllByText('Needs spec').length).toBeGreaterThan(0);
    expect(document.querySelector('#questions')).toBeNull();
    expect(calls.reads).toEqual([]);
  });

  it('scrolls the block into view once when the page opens on #questions', async () => {
    const scroll = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(
      scroll,
    );
    questionsPage({ query: '&period=all#questions' });
    const block = await shownBlock();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(block);
    expect(block.contains(document.activeElement)).toBe(false);
  });

  it('does not scroll without the hash', async () => {
    const scroll = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(
      scroll,
    );
    questionsPage();
    await shownBlock();
    expect(scroll).not.toHaveBeenCalled();
  });

  it('waits for the questions before it scrolls, so the page is long enough', async () => {
    const scroll = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(
      scroll,
    );
    questionsPage({ read: never, query: '&period=all#questions' });
    await screen.findByText('Loading the questions…');
    await settle();
    expect(scroll).not.toHaveBeenCalled();
  });
});
