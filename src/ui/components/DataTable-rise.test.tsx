// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUPS, Grouped, toggle } from '../../test/grouped-table.tsx';
import { REDUCED_MOTION_QUERY } from '../design/motion.ts';
import { RISE_CLASS, RISE_MS } from './DataTable.tsx';
import { FOLD_CLOSE_MS } from './fold-motion.ts';
import { type TableRise, TableRiseContext } from './table-rise.ts';

function reduceMotion(reduce: boolean): void {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query === REDUCED_MOTION_QUERY && reduce,
        media: query,
      }) as MediaQueryList,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  reduceMotion(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the first paint of a table', () => {
  function rowNames(): Record<string, boolean> {
    return Object.fromEntries(
      [...document.querySelectorAll('tr')].map((row) => [
        row.textContent,
        row.classList.contains(RISE_CLASS),
      ]),
    );
  }

  const many = {
    Working: ['r1', 'r2', 'r3', 'r4', 'r5'],
    Merged: ['r6', 'r7', 'r8', 'r9', 'r10'],
  };

  it('raises the first 8 data rows across the group tables, staggered, and not the column headings', () => {
    render(<Grouped groups={many} />);
    expect(document.querySelectorAll('table')).toHaveLength(3);
    expect(rowNames()).toMatchObject({
      Issue: false,
      r1: true,
      r5: true,
      r6: true,
      r8: true,
      r9: false,
      r10: false,
      Total: false,
    });
    const delays = [...document.querySelectorAll<HTMLElement>('.fd-rise')].map(
      (row) => row.style.animationDelay,
    );
    expect(delays[0]).toBe('calc(0 * var(--fd-motion-stagger))');
    expect(delays[7]).toBe('calc(7 * var(--fd-motion-stagger))');
  });

  it('does not raise the summary rows of a table with fewer than 8 rows', () => {
    render(<Grouped />);
    expect(rowNames()).toMatchObject({
      Import: true,
      Export: true,
      Search: true,
      'No work item': false,
      Total: false,
    });
  });

  it('counts the stagger from the open groups only', () => {
    render(<Grouped groups={many} />);
    cleanup();
    render(<Grouped groups={{ Merged: ['m1'], Working: ['w1'] }} />);
    expect(rowNames()).toMatchObject({ m1: true, w1: true });
    expect(screen.getByRole('row', { name: 'w1' }).style.animationDelay).toBe(
      'calc(1 * var(--fd-motion-stagger))',
    );
  });

  it('does not raise the rows a group opens or a refresh brings', () => {
    const { rerender } = render(<Grouped />);
    rerender(<Grouped groups={{ ...GROUPS, Merged: ['Search', 'Sort'] }} />);
    expect(
      screen.getByRole('row', { name: 'Sort' }).classList.contains(RISE_CLASS),
    ).toBe(false);
    fireEvent.click(toggle('Merged'));
    act(() => {
      vi.advanceTimersByTime(FOLD_CLOSE_MS);
    });
    fireEvent.click(toggle('Merged'));
    expect(
      screen
        .getByRole('row', { name: 'Search' })
        .classList.contains(RISE_CLASS),
    ).toBe(false);
  });

  it('takes the rise off once the last row has risen', () => {
    render(<Grouped />);
    const row = screen.getByRole('row', { name: 'Import' });
    act(() => {
      vi.advanceTimersByTime(RISE_MS - 1);
    });
    expect(row.classList.contains(RISE_CLASS)).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(row.classList.contains(RISE_CLASS)).toBe(false);
    expect(row.style.animationDelay).toBe('');
  });

  it('does not raise the rows shown after the database answered again', () => {
    const rise: TableRise = { quiet: true };
    render(
      <TableRiseContext value={rise}>
        <Grouped />
      </TableRiseContext>,
    );
    expect(document.querySelectorAll(`.${RISE_CLASS}`)).toHaveLength(0);
  });

  it('does not raise a table shown again on the same page, as after an empty filter', () => {
    const rise: TableRise = { quiet: false, risen: new Set() };
    const page = (shown: boolean) => (
      <TableRiseContext value={rise}>
        {shown ? <Grouped /> : <p>No issue in this stage.</p>}
      </TableRiseContext>
    );
    const { rerender } = render(page(true));
    expect(document.querySelectorAll(`.${RISE_CLASS}`)).toHaveLength(3);
    rerender(page(false));
    rerender(page(true));
    expect(document.querySelectorAll(`.${RISE_CLASS}`)).toHaveLength(0);
  });
});
