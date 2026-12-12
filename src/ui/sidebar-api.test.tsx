// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { ReadyCounts } from '../sidebar/types.ts';
import { badgeText, linkName, linkTip } from './components/SidebarPanel.tsx';
import { sectionLinks } from './section-links.ts';
import { readyOf, sidebarLoader } from './sidebar-api.ts';

describe('readyOf', () => {
  it('reads the ready counts of a sidebar answer', () => {
    expect(readyOf({ ready: { feature: 3, bug: 0 } })).toEqual({
      feature: 3,
      bug: 0,
    });
  });

  it.each([
    undefined,
    null,
    { status: 'unreachable', refreshSeconds: 10 },
    { ready: null },
    { ready: { feature: 3 } },
    { ready: { feature: '3', bug: 0 } },
    { ready: { feature: -1, bug: 0 } },
    { ready: { feature: 1.5, bug: 0 } },
  ])('rejects %j', (body) => {
    expect(readyOf(body)).toBeUndefined();
  });
});

describe('sidebarLoader', () => {
  function loaderAnswering(body: unknown, status = 200) {
    const fetchImpl = vi.fn<(url: string) => Promise<Response>>((_url) =>
      Promise.resolve(Response.json(body, { status })),
    );
    return {
      fetchImpl,
      load: sidebarLoader(fetchImpl as unknown as typeof fetch),
    };
  }

  it('asks every project without a project, and one project with it', async () => {
    const { fetchImpl, load } = loaderAnswering({
      ready: { feature: 1, bug: 2 },
      jobs: { running: 3 },
      yourMove: 4,
    });
    expect(await load(undefined)).toEqual({
      ready: { feature: 1, bug: 2 },
      running: 3,
      yourMove: 4,
    });
    expect(await load('/home/dev/example app')).toEqual({
      ready: { feature: 1, bug: 2 },
      running: 3,
      yourMove: 4,
    });
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      '/api/sidebar',
      '/api/sidebar?project=%2Fhome%2Fdev%2Fexample+app',
    ]);
  });

  it('gives nothing when the database does not answer', async () => {
    const { load } = loaderAnswering(
      { status: 'unreachable', refreshSeconds: 10 },
      503,
    );
    expect(await load(undefined)).toBeUndefined();
  });

  it('keeps the part of the answer that is valid', async () => {
    const jobsOnly = loaderAnswering({
      ready: { feature: 'x' },
      jobs: { running: 2 },
    });
    expect(await jobsOnly.load(undefined)).toEqual({ running: 2 });
    const readyOnly = loaderAnswering({
      ready: { feature: 1, bug: 0 },
      jobs: { running: -2 },
    });
    expect(await readyOnly.load(undefined)).toEqual({
      ready: { feature: 1, bug: 0 },
    });
    const neither = loaderAnswering({ ready: null, jobs: null });
    expect(await neither.load(undefined)).toBeUndefined();
  });

  it('gives nothing when the request fails', async () => {
    const load = sidebarLoader(() => Promise.reject(new Error('offline')));
    expect(await load(undefined)).toBeUndefined();
  });
});

describe('badges', () => {
  const features = {
    label: 'Features',
    icon: 'features',
    href: '/features',
    current: false,
  } as const;

  it('shows the count up to 99, then 99+', () => {
    expect(badgeText(1)).toBe('1');
    expect(badgeText(99)).toBe('99');
    expect(badgeText(100)).toBe('99+');
  });

  it('names the link and its tooltip with the count', () => {
    const one = { ...features, badge: { count: 1, tone: 'neutral' } } as const;
    expect(linkName(one)).toBe('Features, 1 ready');
    expect(linkTip(one)).toBe('Features · 1 ready');
    const many = {
      ...features,
      badge: { count: 120, tone: 'neutral' },
    } as const;
    expect(linkName(many)).toBe('Features, 120 ready');
  });

  it('keeps the plain name without a badge or at 0', () => {
    expect(linkName(features)).toBe('Features');
    const zero = { ...features, badge: { count: 0, tone: 'neutral' } } as const;
    expect(linkName(zero)).toBe('Features');
    expect(linkTip(zero)).toBe('Features');
  });
});

describe('sectionLinks', () => {
  const ready: ReadyCounts = { feature: 4, bug: 2 };
  const counts = { ready, running: 5, yourMove: 3 };

  it('puts the Your move count on Overview, the ready features on Features and the ready bugs on Bugs', () => {
    const links = sectionLinks('/stats', '/work/app', true, counts);
    expect(
      links
        .filter((link) => link.badge !== undefined)
        .map(({ label, badge }) => [label, badge]),
    ).toEqual([
      ['Overview', { count: 3, tone: 'warning', unit: 'waiting for you' }],
      ['Features', { count: 4, tone: 'neutral' }],
      ['Bugs', { count: 2, tone: 'danger' }],
      ['Jobs', { count: 5, tone: 'neutral', unit: 'running' }],
    ]);
    expect(links.map((link) => link.href)).toContain(
      '/features?project=%2Fwork%2Fapp',
    );
  });

  it('leaves the bug count out with the Bugs link', () => {
    const links = sectionLinks('/', undefined, false, counts);
    expect(links.map((link) => link.label)).not.toContain('Bugs');
    expect(links.filter((link) => link.badge !== undefined)).toHaveLength(3);
  });

  it('lists the sections without Skills nor Roles', () => {
    expect(
      sectionLinks('/', undefined, true).map((link) => link.label),
    ).toEqual([
      'Overview',
      'Features',
      'Bugs',
      'Stats',
      'Frictions',
      'Sessions',
      'Jobs',
      'Runners',
    ]);
  });

  it.each(['/stats', '/stats/skills', '/stats/skills/kit%3Areview'])(
    'makes Stats the current link on %s',
    (pathname) => {
      const current = sectionLinks(pathname, undefined, true).filter(
        (link) => link.current,
      );
      expect(current.map((link) => link.label)).toEqual(['Stats']);
    },
  );

  it('puts the running jobs on Jobs without ready counts, and the ready counts without running ones', () => {
    const jobsOnly = sectionLinks('/', undefined, true, { running: 2 });
    expect(
      jobsOnly.filter((link) => link.badge).map((link) => link.label),
    ).toEqual(['Jobs']);
    const readyOnly = sectionLinks('/', undefined, true, { ready });
    expect(
      readyOnly.filter((link) => link.badge).map((link) => link.label),
    ).toEqual(['Features', 'Bugs']);
  });

  it('shows no badge before the first counts', () => {
    const links = sectionLinks('/', undefined, true);
    expect(links.every((link) => link.badge === undefined)).toBe(true);
  });
});
