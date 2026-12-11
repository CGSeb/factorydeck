import type { ReactElement } from 'react';
import type { FeatureList, FeatureUsage } from '../features/types.ts';
import {
  NUMERIC_CELL,
  SUMMARY_ROW_CLASS,
  TotalRow,
} from './components/DataTable.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { formatCount } from './format.ts';

function UsageCells({
  usage,
  unknownPriceCalls,
  blanks,
  strong,
}: {
  usage: Pick<FeatureUsage, 'sessions' | 'tokenCounts' | 'costUsd'>;
  unknownPriceCalls: number;
  blanks: number;
  strong: boolean;
}): ReactElement {
  return (
    <>
      <td colSpan={blanks} />
      <td className={NUMERIC_CELL}>{formatCount(usage.sessions)}</td>
      <td colSpan={2} />
      <td className={NUMERIC_CELL}>
        <TokenAmount
          counts={usage.tokenCounts}
          costUsd={usage.costUsd}
          unknownPriceCalls={unknownPriceCalls}
          size={strong ? 'strong' : 'inline'}
        />
      </td>
      <td />
      <td />
    </>
  );
}

export function IssueTableOtherRows({
  list,
  blanks,
}: {
  list: FeatureList;
  blanks: number;
}): ReactElement {
  const { noWorkItem, totals } = list;
  return (
    <tbody>
      {noWorkItem !== null && (
        <tr className={SUMMARY_ROW_CLASS}>
          <th scope="row">No work item</th>
          <UsageCells
            usage={noWorkItem}
            unknownPriceCalls={0}
            blanks={blanks}
            strong={false}
          />
        </tr>
      )}
      <TotalRow>
        <th scope="row">Total</th>
        <UsageCells
          usage={totals}
          unknownPriceCalls={totals.unknownPriceCalls}
          blanks={blanks}
          strong
        />
      </TotalRow>
    </tbody>
  );
}
