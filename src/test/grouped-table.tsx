import { screen } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { SUMMARY_ROW_CLASS, TotalRow } from '../ui/components/DataTable.tsx';
import { shownColumns } from '../ui/components/grouped-columns.ts';
import {
  GroupTable,
  GroupedCard,
  GroupedScroll,
} from '../ui/components/GroupedTables.tsx';

export const GROUPS: Record<string, string[]> = {
  Working: ['Import', 'Export'],
  Merged: ['Search'],
};

const COLUMNS = shownColumns([{ label: 'Issue', width: 100 }]);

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
    <GroupedCard label="Issues" look="plain">
      <GroupedScroll label="Issues" minWidth="0">
        {Object.entries(groups).map(([group, names]) => (
          <GroupTable
            key={group}
            name={group}
            count={names.length}
            marker={null}
            columns={COLUMNS}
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
          </GroupTable>
        ))}
        <table aria-label="Total">
          <tbody>
            <tr className={SUMMARY_ROW_CLASS}>
              <th scope="row">No work item</th>
            </tr>
            <TotalRow>
              <th scope="row">Total</th>
            </TotalRow>
          </tbody>
        </table>
      </GroupedScroll>
    </GroupedCard>
  );
}

export function scrollBox(): HTMLElement {
  const box = screen
    .getByRole('region', { name: 'Issues' })
    .querySelector<HTMLElement>('.fd-grouped-scroll');
  if (box === null) throw new Error('No scroll box');
  return box;
}

export function toggle(name: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${name} \\d+$`) });
}

export function tableOf(heading: HTMLElement): HTMLTableElement | null {
  return heading.closest('.fd-grouped-group')?.querySelector('table') ?? null;
}

export function rowsOf(name: string): HTMLTableElement | null {
  return tableOf(toggle(name));
}
