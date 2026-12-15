import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
} from 'react';
import { STAGGERED_ROWS, staggerStyle } from '../design/motion.ts';
import { useMotionTimer } from './motion-timer.ts';
import { StageDot, type StageGroup } from './StageDot.tsx';
import { useTableRise } from './table-rise.ts';
import './layout.css';

export const NUMERIC_CELL = 'fd-num';
export const MISSING_CELL = 'fd-missing';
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

export function useFirstPaintRise(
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
    rows.forEach((row, index) => {
      rise(row, index);
    });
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

export function TotalRow({ children }: { children: ReactNode }): ReactElement {
  return <tr className={`fd-table-total ${SUMMARY_ROW_CLASS}`}>{children}</tr>;
}
