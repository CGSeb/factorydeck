// @vitest-environment happy-dom
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FeatureDetail, FeatureResponse } from '../features/types.ts';
import {
  exportFeature,
  featureLoaderOf,
  uncollectedFeature,
} from './feature-detail-fixtures.ts';
import type { LoadFeature } from './features-api.ts';
import { FeaturePage } from './FeaturePage.tsx';
import {
  detailLoader,
  detailResponse,
  sessionWithSubAgents,
} from './session-fixtures.ts';
import { SessionPage } from './SessionPage.tsx';
import {
  FEATURE_PATH,
  STALE_TITLE,
  type TestPage,
  answersAfterGate,
  go,
  held,
  renderInLayout,
} from './tab-title-fixtures.ts';

function featureRoute(loadFeature: LoadFeature): TestPage {
  return {
    path: 'features/:reference',
    element: <FeaturePage loadFeature={loadFeature} />,
  };
}

function answering(response: FeatureResponse): LoadFeature {
  return () => Promise.resolve(response);
}

const notFoundOnHost: FeatureDetail = {
  ...exportFeature,
  issue: { status: 'not-found' },
};

const blankTitle: FeatureDetail = {
  ...exportFeature,
  issue: { status: 'found', title: '  ', url: 'https://example.test/52' },
};

describe('the tab title of an issue page', () => {
  beforeEach(() => {
    document.title = STALE_TITLE;
  });
  afterEach(() => {
    cleanup();
  });

  it('shows the loading form, never the previous item, until the issue loads', async () => {
    const answer = held<FeatureResponse | undefined>();
    renderInLayout(
      '/sessions/abc',
      [
        {
          path: 'sessions/:id',
          element: (
            <SessionPage
              loadSession={detailLoader(detailResponse(sessionWithSubAgents))}
            />
          ),
        },
        featureRoute(() => answer.promise),
      ],
      [FEATURE_PATH],
    );
    await expect
      .poll(() => document.title)
      .toBe(`${sessionWithSubAgents.title} · FactoryDeck`);
    go(FEATURE_PATH);
    expect(document.title).toBe('#52 · FactoryDeck');
    await act(async () => {
      answer.release({
        status: 'ok',
        refreshSeconds: 3600,
        feature: exportFeature,
      });
      await answer.promise;
    });
    await expect
      .poll(() => document.title)
      .toBe('#52 Export button · FactoryDeck');
  });

  it.each([
    ['not collected', uncollectedFeature, '#28 · FactoryDeck'],
    ['not found on the git host', notFoundOnHost, '#52 · FactoryDeck'],
    ['empty', blankTitle, '#52 · FactoryDeck'],
  ])(
    'reads the number alone when the title is %s',
    async (_case, feature, expected) => {
      renderInLayout(
        `/features/${String(feature.number)}?project=${feature.project}`,
        [featureRoute(featureLoaderOf([feature]))],
      );
      await screen.findByRole('heading', { level: 1 });
      await expect.poll(() => document.title).toBe(expected);
    },
  );

  it.each([
    ['Issue not found.', { status: 'not-found', refreshSeconds: 3600 }],
    [/Database unreachable/, { status: 'unreachable', refreshSeconds: 3600 }],
  ] satisfies [string | RegExp, FeatureResponse][])(
    'reads the number alone when the page shows %s',
    async (text, response) => {
      renderInLayout(FEATURE_PATH, [featureRoute(answering(response))]);
      await screen.findByText(text);
      await expect.poll(() => document.title).toBe('#52 · FactoryDeck');
    },
  );

  it('follows an issue title the refresh brings', async () => {
    const answer = (title: string): FeatureResponse => ({
      status: 'ok',
      refreshSeconds: 0.01,
      feature: {
        ...exportFeature,
        issue: { status: 'found', title, url: 'https://example.test/52' },
      },
    });
    const server = answersAfterGate(answer('Old title'), answer('New title'));
    renderInLayout(FEATURE_PATH, [featureRoute(server.load)]);
    await expect.poll(() => document.title).toBe('#52 Old title · FactoryDeck');
    server.open();
    await expect.poll(() => document.title).toBe('#52 New title · FactoryDeck');
  });
});
