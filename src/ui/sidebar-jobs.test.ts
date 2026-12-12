import { describe, expect, it } from 'vitest';
import { linkName, linkTip } from './components/SidebarPanel.tsx';
import { runningOf, yourMoveOf } from './sidebar-api.ts';

describe('runningOf', () => {
  it('reads the running jobs of a sidebar answer', () => {
    expect(runningOf({ jobs: { running: 3 } })).toBe(3);
    expect(runningOf({ jobs: { running: 0 } })).toBe(0);
  });

  it.each([
    undefined,
    null,
    { ready: { feature: 1, bug: 0 } },
    { jobs: null },
    { jobs: {} },
    { jobs: { running: '3' } },
    { jobs: { running: -1 } },
    { jobs: { running: 1.5 } },
  ])('rejects %j', (body) => {
    expect(runningOf(body)).toBeUndefined();
  });
});

describe('Jobs badge', () => {
  it('names the Jobs link and its tooltip with the running count', () => {
    const jobs = {
      label: 'Jobs',
      icon: 'jobs',
      href: '/jobs',
      current: false,
      badge: { count: 3, tone: 'neutral', unit: 'running' },
    } as const;
    expect(linkName(jobs)).toBe('Jobs, 3 running');
    expect(linkTip(jobs)).toBe('Jobs · 3 running');
    const none = { ...jobs, badge: { ...jobs.badge, count: 0 } };
    expect(linkName(none)).toBe('Jobs');
    expect(linkTip(none)).toBe('Jobs');
  });
});

describe('yourMoveOf', () => {
  it('reads the Your move count of a sidebar answer', () => {
    expect(yourMoveOf({ yourMove: 4 })).toBe(4);
    expect(yourMoveOf({ yourMove: 0 })).toBe(0);
  });

  it.each([
    undefined,
    null,
    { jobs: { running: 1 } },
    { yourMove: '4' },
    { yourMove: -1 },
    { yourMove: 1.5 },
  ])('rejects %j', (body) => {
    expect(yourMoveOf(body)).toBeUndefined();
  });
});

describe('Overview badge', () => {
  it('names the Overview link and its tooltip with the Your move count', () => {
    const overview = {
      label: 'Overview',
      icon: 'overview',
      href: '/',
      current: true,
      badge: { count: 2, tone: 'warning', unit: 'waiting for you' },
    } as const;
    expect(linkName(overview)).toBe('Overview, 2 waiting for you');
    expect(linkTip(overview)).toBe('Overview · 2 waiting for you');
    const none = { ...overview, badge: { ...overview.badge, count: 0 } };
    expect(linkName(none)).toBe('Overview');
  });
});
