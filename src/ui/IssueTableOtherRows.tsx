import type { ReactElement } from 'react';
import type { FeatureList, FeatureUsage } from '../features/types.ts';
import { SUMMARY_ROW_CLASS } from './components/DataTable.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { formatCount } from './format.ts';

function UsageRow({
  name,
  usage,
  unknownPriceCalls,
  className,
}: {
  name: string;
  usage: Pick<FeatureUsage, 'sessions' | 'tokenCounts' | 'costUsd'>;
  unknownPriceCalls: number;
  className: string;
}): ReactElement {
  return (
    <tr className={className}>
      <th scope="row">{name}</th>
      <td>{formatCount(usage.sessions)} sessions</td>
      <td>
        <TokenAmount
          counts={usage.tokenCounts}
          costUsd={usage.costUsd}
          unknownPriceCalls={unknownPriceCalls}
        />{' '}
        tokens
      </td>
    </tr>
  );
}

export function IssueTableOtherRows({
  list,
}: {
  list: FeatureList;
}): ReactElement {
  const { noWorkItem } = list;
  const totals = list.listedTotals ?? list.totals;
  return (
    <table className="fd-features-table fd-features-summary" aria-label="Total">
      <tbody>
        {noWorkItem !== null && (
          <UsageRow
            name="No work item"
            usage={noWorkItem}
            unknownPriceCalls={0}
            className={`${SUMMARY_ROW_CLASS} fd-features-no-work-item`}
          />
        )}
        <UsageRow
          name="Total"
          usage={totals}
          unknownPriceCalls={totals.unknownPriceCalls}
          className={`${SUMMARY_ROW_CLASS} fd-features-total`}
        />
      </tbody>
    </table>
  );
}
