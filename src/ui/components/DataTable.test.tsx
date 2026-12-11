// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REDUCED_MOTION_QUERY } from '../design/motion.ts';
import { DataTable, GroupRows, RISE_CLASS, RISE_MS } from './DataTable.tsx';
import { FOLD_CLOSE_MS, FOLD_OPEN_MS } from './fold-motion.ts';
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

const GROUPS: Record<string, string[]> = {
  Working: ['Import', 'Export'],
  Merged: ['Search'],
};

function Rows({ names }: { names: readonly string[] }): ReactElement {
  return (
    <>
      {names.map((name) => (
        <tr key={name}>
          <th scope="row">{name}</th>
        </tr>
      ))}
    </>
  );
}

function Grouped({
  groups = GROUPS,
  selected = null,
}: {
  groups?: Record<string, string[]>;
  selected?: string | null;
}): ReactElement {
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  return (
    <DataTable label="Issues">
      <table>
        {Object.entries(groups).map(([group, names]) => (
          <GroupRows
            key={group}
            name={group}
            count={names.length}
            colSpan={1}
            marker={{ color: 'var(--fd-muted)' }}
            fold={
              group === selected
                ? { expanded: true }
                : {
                    expanded: folded[group] !== true,
                    onToggle: () => {
                      setFolded({ ...folded, [group]: folded[group] !== true });
                    },
                  }
            }
          >
            <Rows names={names} />
          </GroupRows>
        ))}
        <tfoot>
          <tr className="fd-table-total">
            <th scope="row">Total</th>
          </tr>
        </tfoot>
      </table>
    </DataTable>
  );
}

function toggle(name: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${name} \\d+$`) });
}

function rowsOf(name: string): HTMLElement | null {
  const header = toggle(name).closest('tbody');
  const next = header?.nextElementSibling;
  return next instanceof HTMLElement &&
    next.classList.contains('fd-table-group-rows')
    ? next
    : null;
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

describe('folding a group', () => {
  it('sets the fold at the press, hides the folding rows, then removes them', () => {
    render(<Grouped />);
    const button = toggle('Working');
    button.focus();
    fireEvent.click(button);
    expect(button?.getAttribute('aria-expanded')).toBe('false');
    const rows = rowsOf('Working');
    expect(rows?.getAttribute('data-fold')).toBe('closing');
    expect(rows?.getAttribute('aria-hidden')).toBe('true');
    expect(rows?.hasAttribute('inert')).toBe(true);
    expect(screen.queryByRole('rowheader', { name: 'Import' })).toBeNull();
    expect(document.activeElement).toBe(button);
    act(() => {
      vi.advanceTimersByTime(FOLD_CLOSE_MS - 1);
    });
    expect(rowsOf('Working')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(rowsOf('Working')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('opens a group with its rows at once and ends the motion after the open time', () => {
    render(<Grouped />);
    fireEvent.click(toggle('Merged'));
    act(() => {
      vi.advanceTimersByTime(FOLD_CLOSE_MS);
    });
    fireEvent.click(toggle('Merged'));
    expect(toggle('Merged')?.getAttribute('aria-expanded')).toBe('true');
    expect(rowsOf('Merged')?.getAttribute('data-fold')).toBe('opening');
    expect(rowsOf('Merged')?.hasAttribute('aria-hidden')).toBe(false);
    expect(screen.getByRole('rowheader', { name: 'Search' }).isConnected).toBe(
      true,
    );
    act(() => {
      vi.advanceTimersByTime(FOLD_OPEN_MS);
    });
    expect(rowsOf('Merged')?.hasAttribute('data-fold')).toBe(false);
  });

  it('ignores a press on the header during its motion', () => {
    render(<Grouped />);
    fireEvent.click(toggle('Working'));
    fireEvent.click(toggle('Working'));
    expect(toggle('Working')?.getAttribute('aria-expanded')).toBe('false');
    act(() => {
      vi.advanceTimersByTime(FOLD_CLOSE_MS);
    });
    expect(rowsOf('Working')).toBeNull();
    fireEvent.click(toggle('Working'));
    expect(toggle('Working')?.getAttribute('aria-expanded')).toBe('true');
  });

  it('lets another group fold during the motion of the first', () => {
    render(<Grouped />);
    fireEvent.click(toggle('Working'));
    fireEvent.click(toggle('Merged'));
    expect(toggle('Merged')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('ends the motion at the rows a refresh brings', () => {
    const { rerender } = render(<Grouped />);
    fireEvent.click(toggle('Merged'));
    act(() => {
      vi.advanceTimersByTime(FOLD_CLOSE_MS);
    });
    fireEvent.click(toggle('Merged'));
    rerender(<Grouped groups={{ ...GROUPS, Merged: ['Search', 'Sort'] }} />);
    expect(rowsOf('Merged')?.getAttribute('data-fold')).toBe('opening');
    act(() => {
      vi.advanceTimersByTime(FOLD_OPEN_MS);
    });
    const rows = rowsOf('Merged');
    expect(rows?.hasAttribute('data-fold')).toBe(false);
    expect(
      within(rows ?? document.body)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Search', 'Sort']);
  });

  it('folds and opens at once under reduced motion', () => {
    reduceMotion(true);
    render(<Grouped />);
    fireEvent.click(toggle('Working'));
    expect(rowsOf('Working')).toBeNull();
    fireEvent.click(toggle('Working'));
    expect(rowsOf('Working')?.hasAttribute('data-fold')).toBe(false);
    expect(screen.getByRole('rowheader', { name: 'Import' }).isConnected).toBe(
      true,
    );
  });

  it('applies a fold that changes without a press at once', () => {
    const { rerender } = render(<Grouped selected="Working" />);
    expect(rowsOf('Merged')).not.toBeNull();
    fireEvent.click(toggle('Merged'));
    rerender(<Grouped selected="Merged" />);
    const merged = screen.getByText('Merged').closest('tbody');
    const rows = merged?.nextElementSibling;
    expect(rows?.hasAttribute('data-fold')).toBe(false);
    expect(rows?.hasAttribute('aria-hidden')).toBe(false);
    expect(screen.getByRole('rowheader', { name: 'Search' }).isConnected).toBe(
      true,
    );
  });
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

  it('raises the first 8 data rows across groups, staggered, and not the group headers', () => {
    render(<Grouped groups={many} />);
    expect(rowNames()).toMatchObject({
      Working5: false,
      Merged5: false,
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
});
