// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP, featureList, found, withoutCall } from './feature-fixtures.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('IssueGroupsTable last activity', () => {
  it('moves a relative time forward without a reload', () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 24, 14, 5, 0) });
    const lastAt = new Date(2026, 10, 24, 14, 4, 40).toISOString();
    const row = {
      ...withoutCall(found(APP, 61, 'Bulk import'), 'working'),
      allTime: { sessions: 1, lastAt },
    };
    render(
      <MemoryRouter>
        <IssueGroupsTable
          list={featureList([row], null)}
          filters={{ period: 'all', project: APP }}
          sort="last"
          stage={null}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('just now').getAttribute('datetime')).toBe(lastAt);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText('1 min ago').getAttribute('datetime')).toBe(lastAt);
  });
});
