import { describe, expect, it } from 'vitest';
import { APP, LIB } from './feature-fixtures.ts';
import { needsPersonRows, reasonLabel, waitText } from './needs-person.ts';
import { WAITING_NOW, someWaiting } from './waiting-fixtures.ts';

describe('needsPersonRows', () => {
  it('labels each reason, links the issue with the period and keeps the order', () => {
    const rows = needsPersonRows(someWaiting, { period: '30d' }, WAITING_NOW);
    expect(rows.map((row) => Number(row.reference))).toEqual([
      58, 63, 66, 71, 69,
    ]);
    expect(rows[1]).toMatchObject({
      label: '#63 Audit log filters',
      href: `/features/63?project=${encodeURIComponent(LIB)}&period=30d`,
      wait: '3 h 05 min',
    });
    expect(rows[0]?.wait).toBe('1 d 4 h');
    expect(rows[1]?.reasons.map(({ label }) => label)).toEqual([
      'Blocked',
      'Spec question',
    ]);
    expect(rows[0]?.reasons.map(({ label }) => label)).toEqual([
      'Below threshold (48)',
    ]);
    expect(rows[2]?.reasons.map(({ label }) => label)).toEqual([
      'Gates failed',
    ]);
    expect(rows[3]?.wait).toBe('—');
  });

  it('links a bug to its bug page', () => {
    const [first, ...rest] = someWaiting.issues;
    if (first === undefined) throw new Error('No waiting issue');
    const rows = needsPersonRows(
      { ...someWaiting, issues: [{ ...first, kind: 'bug' }, ...rest] },
      { period: '30d' },
      WAITING_NOW,
    );
    expect(rows[0]?.href).toBe(
      `/bugs/${String(first.number)}?project=${encodeURIComponent(first.project)}&period=30d`,
    );
    expect(rows[1]?.href).toMatch(/^\/features\//);
  });

  it('links a spec question to the questions block of the issue page', () => {
    const rows = needsPersonRows(someWaiting, { period: '30d' }, WAITING_NOW);
    expect(rows[1]?.reasons).toEqual([
      { label: 'Blocked', link: null },
      {
        label: 'Spec question',
        link: {
          text: 'Answer',
          href: `/features/63?project=${encodeURIComponent(LIB)}&period=30d#questions`,
        },
      },
    ]);
  });

  it('links Below threshold and Gates failed to the pull request block', () => {
    const rows = needsPersonRows(someWaiting, { period: '30d' }, WAITING_NOW);
    const first = someWaiting.issues[0];
    if (first === undefined) throw new Error('No waiting issue');
    expect(rows[0]?.reasons).toEqual([
      {
        label: 'Below threshold (48)',
        link: {
          text: 'Review',
          href: `/features/${String(first.number)}?project=${encodeURIComponent(first.project)}&period=30d#pull-request`,
        },
      },
    ]);
    expect(rows[2]?.reasons[0]?.link?.text).toBe('Review');
    expect(rows[2]?.reasons[0]?.link?.href).toMatch(/#pull-request$/);
  });

  it('links a bug review to the bug page', () => {
    const first = someWaiting.issues[0];
    if (first === undefined) throw new Error('No waiting issue');
    const rows = needsPersonRows(
      { ...someWaiting, issues: [{ ...first, kind: 'bug' }] },
      { period: '7d' },
      WAITING_NOW,
    );
    expect(rows[0]?.reasons[0]?.link?.href).toBe(
      `/bugs/${String(first.number)}?project=${encodeURIComponent(first.project)}&period=7d#pull-request`,
    );
  });

  it('links a bug spec question to the bug page', () => {
    const second = someWaiting.issues[1];
    if (second === undefined) throw new Error('No waiting issue');
    const rows = needsPersonRows(
      { ...someWaiting, issues: [{ ...second, kind: 'bug' }] },
      { period: '7d' },
      WAITING_NOW,
    );
    expect(rows[0]?.reasons[1]?.link?.href).toBe(
      `/bugs/63?project=${encodeURIComponent(LIB)}&period=7d#questions`,
    );
  });

  it('colours the projects in the order of every project', () => {
    const rows = needsPersonRows(someWaiting, { period: '7d' }, WAITING_NOW);
    const app = rows.find((row) => row.project === APP);
    const lib = rows.find((row) => row.project === LIB);
    expect(app?.projectColor).not.toBe(lib?.projectColor);
  });

  it('shows only the number of an issue with no title', () => {
    const [first] = someWaiting.issues;
    if (first === undefined) throw new Error('No waiting issue');
    const rows = needsPersonRows(
      { ...someWaiting, issues: [{ ...first, title: ' ' }] },
      { period: '7d' },
      WAITING_NOW,
    );
    expect(rows[0]?.label).toBe('#58');
  });
});

describe('reasonLabel', () => {
  it('adds the score to Below threshold only', () => {
    expect(reasonLabel('below-threshold', 48)).toBe('Below threshold (48)');
    expect(reasonLabel('below-threshold', 0)).toBe('Below threshold (0)');
    expect(reasonLabel('below-threshold', undefined)).toBe('Below threshold');
    expect(reasonLabel('gates-failed', undefined)).toBe('Gates failed');
    expect(reasonLabel('blocked', undefined)).toBe('Blocked');
    expect(reasonLabel('spec-question', undefined)).toBe('Spec question');
  });
});

describe('waitText', () => {
  it('shows the elapsed time, or — when the start is unknown', () => {
    const now = new Date('2026-11-24T15:00:00Z');
    expect(waitText('2026-11-24T11:55:00Z', now)).toBe('3 h 05 min');
    expect(waitText('2026-11-23T11:00:00Z', now)).toBe('1 d 4 h');
    expect(waitText(null, now)).toBe('—');
  });
});
