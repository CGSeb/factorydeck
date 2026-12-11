import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
} from 'react';
import { STAGGERED_ROWS, staggerStyle } from '../design/motion.ts';
import { useFoldMotion } from './fold-motion.ts';
import { Icon } from './Icon.tsx';
import { useMotionTimer } from './motion-timer.ts';
import { StageDot, type StageGroup } from './StageDot.tsx';
import { useTableRise } from './table-rise.ts';
import './layout.css';

export const NUMERIC_CELL = 'fd-num';
export const RISE_CLASS = 'fd-rise';
export const WASH_CLASS = 'fd-row-wash';
export const SUMMARY_ROW_CLASS = 'fd-table-summary';
export const RISE_MS = 320 + STAGGERED_ROWS * 35;

export interface DataTableProps {
  label: string;
  children: ReactNode;
}

function dataRows(region: HTMLElement): HTMLTableRowElement[] {
  return [...region.querySelectorAll<HTMLTableRowElement>('tbody > tr')].filter(
    (row) =>
      !row.classList.contains('fd-table-group') &&
      !row.classList.contains(SUMMARY_ROW_CLASS) &&
      row.querySelector('.fd-show-more') === null,
  );
}

function rise(row: HTMLTableRowElement, index: number): void {
  const { animationDelay } = staggerStyle(index);
  row.classList.add(RISE_CLASS);
  row.style.animationDelay = String(animationDelay);
}

function settle(row: HTMLTableRowElement): void {
  row.classList.remove(RISE_CLASS);
  row.style.removeProperty('animation-delay');
}

function useFirstPaintRise(
  region: RefObject<HTMLDivElement | null>,
  label: string,
): void {
  const store = useTableRise();
  const timer = useMotionTimer();
  const quiet = store?.quiet === true || store?.risen?.has(label) === true;
  useLayoutEffect(() => {
    const element = region.current;
    if (quiet || element === null) return undefined;
    const rows = dataRows(element).slice(0, STAGGERED_ROWS);
    if (rows.length === 0) return undefined;
    store?.risen?.add(label);
    rows.forEach(rise);
    const cancel = timer(RISE_MS, () => {
      rows.forEach(settle);
    });
    return () => {
      cancel();
      rows.forEach(settle);
    };
  }, []);
}

export function DataTable({ label, children }: DataTableProps): ReactElement {
  const region = useRef<HTMLDivElement>(null);
  useFirstPaintRise(region, label);
  return (
    <div
      ref={region}
      className="fd-table-scroll"
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      {children}
    </div>
  );
}

export type GroupMarker = { stage: StageGroup } | { color: string };

export interface GroupHeaderRowProps {
  name: string;
  count: number;
  colSpan: number;
  marker: GroupMarker;
  note?: ReactNode;
  /** With `onToggle`, the header becomes a button that folds the group's rows. */
  expanded?: boolean;
  onToggle?: (() => void) | undefined;
}

export function GroupMarkerDot({
  marker,
}: {
  marker: GroupMarker;
}): ReactElement {
  return 'stage' in marker ? (
    <StageDot group={marker.stage} />
  ) : (
    <span
      className="fd-table-dot"
      aria-hidden="true"
      style={{ background: marker.color }}
    />
  );
}

export function GroupHeaderRow({
  name,
  count,
  colSpan,
  marker,
  note,
  expanded = true,
  onToggle,
}: GroupHeaderRowProps): ReactElement {
  const label = (
    <span className="fd-table-group-label">
      <GroupMarkerDot marker={marker} />
      {name}
      <span className="fd-table-group-count">{count}</span>
    </span>
  );
  const head =
    onToggle === undefined ? (
      label
    ) : (
      <button
        type="button"
        className="fd-table-group-toggle"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <Icon name="chevron" size={14} className="fd-table-group-chevron" />
        {label}
      </button>
    );
  return (
    <tr className="fd-table-group">
      <th scope="colgroup" colSpan={colSpan}>
        {note === undefined ? (
          head
        ) : (
          <span className="fd-table-group-head">
            {head}
            <span className="fd-table-group-note">{note}</span>
          </span>
        )}
      </th>
    </tr>
  );
}

export interface GroupRowsProps extends Omit<
  GroupHeaderRowProps,
  'expanded' | 'onToggle'
> {
  fold?: { expanded: boolean; onToggle?: (() => void) | undefined };
  children?: ReactNode;
}

export function GroupRows({
  fold = { expanded: true },
  children,
  ...header
}: GroupRowsProps): ReactElement {
  const motion = useFoldMotion(fold);
  const closing = motion.phase === 'closing';
  return (
    <>
      <tbody>
        <GroupHeaderRow
          {...header}
          expanded={fold.expanded}
          onToggle={motion.onToggle}
        />
      </tbody>
      {motion.shown && (
        <tbody
          ref={motion.rows}
          className="fd-table-group-rows"
          data-fold={motion.phase === 'still' ? undefined : motion.phase}
          aria-hidden={closing || undefined}
          inert={closing}
        >
          {children}
        </tbody>
      )}
    </>
  );
}

export function TotalRow({ children }: { children: ReactNode }): ReactElement {
  return <tr className={`fd-table-total ${SUMMARY_ROW_CLASS}`}>{children}</tr>;
}
