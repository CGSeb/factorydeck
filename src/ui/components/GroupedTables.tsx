import { type ReactElement, type ReactNode, useId, useRef } from 'react';
import { NUMERIC_CELL, useFirstPaintRise } from './DataTable.tsx';
import { useFoldMotion } from './fold-motion.ts';
import { type GroupColumn, columnClass } from './grouped-columns.ts';
import { Icon } from './Icon.tsx';
import './layout.css';
import './grouped-columns.css';

export type GroupedLook = 'band' | 'plain';

export interface GroupedCardProps {
  label: string;
  look: GroupedLook;
  children: ReactNode;
}

export function GroupedCard({
  label,
  look,
  children,
}: GroupedCardProps): ReactElement {
  return (
    <section className="fd-grouped-card" data-look={look} aria-label={label}>
      {children}
    </section>
  );
}

export function GroupedCardFrame({
  look,
  children,
}: Omit<GroupedCardProps, 'label'>): ReactElement {
  return (
    <div className="fd-grouped-card" data-look={look}>
      {children}
    </div>
  );
}

export interface GroupedScrollProps {
  label: string;
  children: ReactNode;
}

export function GroupedScroll({
  label,
  children,
}: GroupedScrollProps): ReactElement {
  const region = useRef<HTMLDivElement>(null);
  useFirstPaintRise(region, label);
  return (
    <div ref={region} className="fd-table-scroll fd-grouped-scroll">
      <div className="fd-grouped-tables">{children}</div>
    </div>
  );
}

export interface GroupFold {
  expanded: boolean;
  onToggle?: (() => void) | undefined;
}

export interface GroupHeadingProps {
  name: string;
  nameId: string;
  count: number;
  marker: ReactNode;
  note?: ReactNode;
  expanded: boolean;
  onToggle: (() => void) | undefined;
}

export function GroupHeading({
  name,
  nameId,
  count,
  marker,
  note,
  expanded,
  onToggle,
}: GroupHeadingProps): ReactElement {
  const label = (
    <>
      {marker}
      <span id={nameId}>{name}</span>
      <span className="fd-group-count">{count}</span>
    </>
  );
  return (
    <h2 className="fd-group-heading">
      {onToggle === undefined ? (
        <span className="fd-group-toggle">{label}</span>
      ) : (
        <button
          type="button"
          className="fd-group-toggle"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          <Icon name="chevron" size={14} className="fd-table-group-chevron" />
          {label}
        </button>
      )}
      {note !== undefined && <span className="fd-group-note">{note}</span>}
    </h2>
  );
}

export function ColumnSet({
  columns,
}: {
  columns: readonly GroupColumn[];
}): ReactElement {
  return (
    <thead>
      <tr>
        {columns.map(({ key, label, numeric }) => (
          <th
            key={key}
            scope="col"
            className={
              numeric === true
                ? `${columnClass(key)} ${NUMERIC_CELL}`
                : columnClass(key)
            }
          >
            {label}
          </th>
        ))}
      </tr>
    </thead>
  );
}

export interface GroupTableProps {
  name: string;
  count: number;
  marker: ReactNode;
  note?: ReactNode;
  fold?: GroupFold;
  columns: readonly GroupColumn[];
  className?: string;
  children: ReactNode;
}

export function GroupTable({
  name,
  count,
  marker,
  note,
  fold = { expanded: true },
  columns,
  className,
  children,
}: GroupTableProps): ReactElement {
  const nameId = useId();
  const motion = useFoldMotion<HTMLTableElement>(fold);
  const closing = motion.phase === 'closing';
  return (
    <div className="fd-grouped-group">
      <GroupHeading
        name={name}
        nameId={nameId}
        count={count}
        marker={marker}
        note={note}
        expanded={fold.expanded}
        onToggle={motion.onToggle}
      />
      {motion.shown && (
        <table
          ref={motion.rows}
          className={[
            'fd-grouped-table',
            'fd-table-group-rows',
            ...(className === undefined ? [] : [className]),
          ].join(' ')}
          aria-labelledby={nameId}
          data-fold={motion.phase === 'still' ? undefined : motion.phase}
          aria-hidden={closing || undefined}
          inert={closing}
        >
          <ColumnSet columns={columns} />
          <tbody>{children}</tbody>
        </table>
      )}
    </div>
  );
}
