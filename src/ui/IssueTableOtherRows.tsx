import type { ReactElement } from 'react';
import type { FeatureList, FeatureUsage } from '../features/types.ts';
import { NUMERIC_CELL, SUMMARY_ROW_CLASS } from './components/DataTable.tsx';
import type { ShownColumn } from './components/grouped-columns.ts';
import { GroupColumnWidths } from './components/GroupedTables.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { formatCount } from './format.ts';

const SUMMARY_LABEL = 'Total';
const ROW_HEADER = 'Issue';
const FIGURES = ['Sessions', 'Tokens'] as const;

function isFigure(label: string): boolean {
  return (FIGURES as readonly string[]).includes(label);
}

function SummaryHead({
  columns,
}: {
  columns: readonly ShownColumn[];
}): ReactElement {
  return (
    <thead>
      <tr>
        {columns.map(({ label }) =>
          label === ROW_HEADER || isFigure(label) ? (
            <th
              key={label}
              scope="col"
              className={isFigure(label) ? NUMERIC_CELL : undefined}
            >
              {label}
            </th>
          ) : (
            <td key={label} />
          ),
        )}
      </tr>
    </thead>
  );
}

function UsageRow({
  name,
  usage,
  unknownPriceCalls,
  columns,
  className,
}: {
  name: string;
  usage: Pick<FeatureUsage, 'sessions' | 'tokenCounts' | 'costUsd'>;
  unknownPriceCalls: number;
  columns: readonly ShownColumn[];
  className: string;
}): ReactElement {
  return (
    <tr className={className}>
      {columns.map(({ label }) => {
        if (label === ROW_HEADER) {
          return (
            <th key={label} scope="row">
              {name}
            </th>
          );
        }
        if (label === 'Sessions') {
          return (
            <td key={label} className={NUMERIC_CELL}>
              {formatCount(usage.sessions)}
            </td>
          );
        }
        if (label === 'Tokens') {
          return (
            <td key={label} className={NUMERIC_CELL}>
              <TokenAmount
                counts={usage.tokenCounts}
                costUsd={usage.costUsd}
                unknownPriceCalls={unknownPriceCalls}
              />
            </td>
          );
        }
        return <td key={label} />;
      })}
    </tr>
  );
}

export function IssueTableOtherRows({
  list,
  columns,
}: {
  list: FeatureList;
  columns: readonly ShownColumn[];
}): ReactElement {
  const { noWorkItem, totals } = list;
  return (
    <table
      className="fd-grouped-table fd-features-table fd-features-summary"
      aria-label={SUMMARY_LABEL}
    >
      <GroupColumnWidths columns={columns} />
      <SummaryHead columns={columns} />
      <tbody>
        {noWorkItem !== null && (
          <UsageRow
            name="No work item"
            usage={noWorkItem}
            unknownPriceCalls={0}
            columns={columns}
            className={`${SUMMARY_ROW_CLASS} fd-features-no-work-item`}
          />
        )}
        <UsageRow
          name="Total"
          usage={totals}
          unknownPriceCalls={totals.unknownPriceCalls}
          columns={columns}
          className={`${SUMMARY_ROW_CLASS} fd-features-total`}
        />
      </tbody>
    </table>
  );
}
