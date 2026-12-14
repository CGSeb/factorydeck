// @vitest-environment happy-dom
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  KEY,
  button,
  page,
  press,
  settle,
  shownBlock,
} from '../test/pull-request-page.tsx';
import { RUNNING_JOB } from './build-fixtures.ts';
import { featureResponse } from './feature-detail-fixtures.ts';
import type { LoadFeature } from './features-api.ts';
import type { PullRequestOutcome } from './pull-request-api.ts';
import {
  closingRequest,
  liveWith,
  reviewBug,
  reviewFeature,
} from './pull-request-fixtures.ts';
import { never } from './never.ts';
import { needsSpecFeature } from './questions-fixtures.ts';
import { idleFeature } from './without-sessions-fixtures.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Pull request block', () => {
  it('shows the live pull request under the header, after the questions', async () => {
    const { reads } = page({
      features: [
        {
          ...reviewFeature(),
          detail: {
            ...needsSpecFeature.detail!,
            requests: [closingRequest(84)],
          },
        },
      ],
      withQuestions: true,
    });
    const block = await shownBlock();
    expect(reads).toEqual([KEY]);
    const link = within(block).getByRole('link', {
      name: '#84 feat: Import button ↗',
    });
    expect(link.getAttribute('href')).toBe(
      'https://github.com/example-org/example-app/pull/84',
    );
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noreferrer');
    expect(within(block).getByText('Checks passing').dataset['tone']).toBe(
      'success',
    );
    expect(within(block).queryByText('Conflicts with the base')).toBeNull();
    const questions = await screen.findByRole('heading', {
      name: 'Open questions',
    });
    const header = document.querySelector('.fd-page-header');
    const timeline = screen.getByRole('heading', { name: 'Where it stands' });
    expect(header?.compareDocumentPosition(block) ?? 0).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(questions.compareDocumentPosition(block)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(block.compareDocumentPosition(timeline)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('shows the block on the bug page too', async () => {
    const { reads } = page({ features: [reviewBug], kind: 'bug' });
    const block = await shownBlock();
    expect(block.closest('.fd-issue-page')).not.toBeNull();
    expect(reads).toEqual([KEY]);
  });

  it.each([
    ['no closing pull request', reviewFeature([])],
    ['a merged one', reviewFeature([closingRequest(84, { state: 'merged' })])],
    ['a closed one', reviewFeature([closingRequest(84, { state: 'closed' })])],
    [
      'a closed issue',
      {
        ...reviewFeature(),
        detail: { ...reviewFeature().detail!, state: 'closed' as const },
      },
    ],
  ])('sends nothing and shows no block with %s', async (_, feature) => {
    const { reads } = page({ features: [feature] });
    await screen.findByRole('heading', { name: 'Where it stands' });
    await settle();
    expect(document.querySelector('#pull-request')).toBeNull();
    expect(reads).toEqual([]);
  });

  it('leaves the block out on a 404', async () => {
    page({ read: () => ({ status: 'missing' }) });
    await screen.findByRole('heading', { name: 'Where it stands' });
    await settle();
    expect(document.querySelector('#pull-request')).toBeNull();
  });

  it('keeps its place with Loading the pull request… while it loads', async () => {
    page({ read: never });
    await screen.findByText('Loading the pull request…');
    expect(document.querySelector('#pull-request')).not.toBeNull();
  });

  it('says the pull request is no longer open on a null answer', async () => {
    page({ read: () => ({ status: 'ok', pullRequest: null }) });
    expect(
      await screen.findByText(
        'The pull request is no longer open. The issue updates at the next collection.',
      ),
    ).not.toBeNull();
    expect(
      within(document.body).queryByRole('button', { name: 'Merge' }),
    ).toBeNull();
  });

  it('shows a read error with Reload, which reads again', async () => {
    let answer: PullRequestOutcome = {
      status: 'failed',
      message: 'Database unreachable. Try again in a moment.',
    };
    const { reads } = page({ read: () => answer });
    const failed = await screen.findByText(
      /Could not read the pull request: Database unreachable\. Try again in a moment\./,
    );
    answer = liveWith({});
    await press(within(failed).getByRole('button', { name: 'Reload' }));
    await shownBlock();
    expect(reads).toHaveLength(2);
  });

  it('reads again only when the collected pull request number changes', async () => {
    const sequence = [
      reviewFeature(),
      reviewFeature(),
      reviewFeature([
        closingRequest(84),
        closingRequest(90, { createdAt: '2026-11-24T09:00:00.000Z' }),
      ]),
    ];
    let index = 0;
    const loadFeature = vi.fn<LoadFeature>(() => {
      const feature = sequence[Math.min(index, sequence.length - 1)];
      index += 1;
      return Promise.resolve({
        ...featureResponse(feature ?? idleFeature),
        refreshSeconds: 0.005,
      });
    });
    const calls = page({ loadFeature, query: '' });
    await waitFor(() => {
      expect(loadFeature.mock.calls.length).toBeGreaterThan(6);
    });
    expect(calls.reads).toHaveLength(2);
  });

  it.each([
    [
      liveWith({ checks: 'failing', draft: true }),
      RUNNING_JOB,
      'A job is already working on this issue.',
    ],
    [
      liveWith({ checks: 'failing', draft: true }),
      null,
      'The pull request is a draft.',
    ],
    [
      liveWith({ checks: 'failing', mergeable: false }),
      null,
      'Checks are failing.',
    ],
    [
      liveWith({ checks: 'pending', mergeable: false }),
      null,
      'Checks are still running.',
    ],
    [liveWith({ mergeable: false }), null, 'Conflicts with the base.'],
  ])(
    'disables Merge with the first reason that applies',
    async (read, job, reason) => {
      page({ read: () => read, features: [{ ...reviewFeature(), job }] });
      const block = await shownBlock();
      expect(button(block, 'Merge').disabled).toBe(true);
      expect(within(block).getByText(reason)).not.toBeNull();
      expect(button(block, 'Ask for changes').disabled).toBe(job !== null);
    },
  );

  it('enables Merge with no checks and an unknown mergeable state', async () => {
    page({
      read: () =>
        liveWith({ checks: 'none', mergeable: null, mergeMethod: 'merge' }),
    });
    const block = await shownBlock();
    const merge = button(block, 'Merge');
    expect(merge.disabled).toBe(false);
    expect(merge.title).toBe('Merge commit');
  });

  it('scrolls to the block once when the page opens on #pull-request', async () => {
    const scroll = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(
      scroll,
    );
    page({ query: '&period=all#pull-request' });
    const block = await shownBlock();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(block);
  });

  it('does not scroll without a block', async () => {
    const scroll = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(
      scroll,
    );
    page({ features: [reviewFeature([])], query: '&period=all#pull-request' });
    await screen.findByRole('heading', { name: 'Where it stands' });
    await settle();
    expect(scroll).not.toHaveBeenCalled();
  });

  it('shows no block on an older version of a bug', async () => {
    const { reads } = page({
      features: [reviewBug],
      kind: 'bug',
      query: '&period=all&version=1',
    });
    await settle();
    await settle();
    expect(document.querySelector('#pull-request')).toBeNull();
    expect(reads).toEqual([]);
  });

  it('hides the block when the version bar goes to an older version', async () => {
    const span = {
      startedAt: '2026-11-10T09:00:00.000Z',
      endedAt: null,
      reopenedAt: null,
      count: 2,
    };
    const loadFeature = vi.fn<LoadFeature>((_key, _filters, version) =>
      Promise.resolve(
        featureResponse({
          ...reviewBug,
          version: { ...span, number: version ?? 2 },
        }),
      ),
    );
    page({ loadFeature, kind: 'bug' });
    await shownBlock();
    await press(screen.getByRole('button', { name: 'Previous version' }));
    await settle();
    expect(loadFeature).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      1,
    );
    expect(document.querySelector('#pull-request')).toBeNull();
  });
});
