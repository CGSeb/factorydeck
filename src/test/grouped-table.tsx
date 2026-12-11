import { screen } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import {
  DataTable,
  GroupRows,
  SUMMARY_ROW_CLASS,
  TotalRow,
} from '../ui/components/DataTable.tsx';

export const GROUPS: Record<string, string[]> = {
  Working: ['Import', 'Export'],
  Merged: ['Search'],
};

export function Rows({ names }: { names: readonly string[] }): ReactElement {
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

export function Grouped({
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
        <tbody>
          <tr className={SUMMARY_ROW_CLASS}>
            <th scope="row">No work item</th>
          </tr>
          <TotalRow>
            <th scope="row">Total</th>
          </TotalRow>
        </tbody>
      </table>
    </DataTable>
  );
}

export function toggle(name: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${name} \\d+$`) });
}

export function rowsOf(name: string): HTMLElement | null {
  const header = toggle(name).closest('tbody');
  const next = header?.nextElementSibling;
  return next instanceof HTMLElement &&
    next.classList.contains('fd-table-group-rows')
    ? next
    : null;
}
