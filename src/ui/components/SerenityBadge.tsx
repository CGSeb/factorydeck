import type { ReactElement } from 'react';
import { MISSING } from '../format.ts';
import { FigureText } from './FigureText.tsx';
import { columnClass } from './grouped-columns.ts';
import { MISSING_CELL, NUMERIC_CELL } from './DataTable.tsx';
import { pillStyle } from './label-styles.ts';

export interface SerenityScore {
  score: number;
  threshold: number;
  firstScore?: number;
}

export function serenityScore(report: SerenityScore): SerenityScore {
  return report.firstScore === undefined
    ? { score: report.score, threshold: report.threshold }
    : {
        score: report.score,
        threshold: report.threshold,
        firstScore: report.firstScore,
      };
}

export function SerenityBadge({
  report,
}: {
  report: SerenityScore | null;
}): ReactElement | null {
  if (report === null) return null;
  const passed = report.score >= report.threshold;
  const tone = passed ? 'success' : 'warning';
  const score =
    report.firstScore === undefined
      ? `serenity ${report.score}`
      : `serenity ${report.firstScore} → ${report.score}`;
  return (
    <span data-tone={tone} style={pillStyle(tone)}>
      {passed ? score : `${score} · below threshold`}
    </span>
  );
}

export function SerenityCell({
  report,
}: {
  report: { score: number; threshold: number } | null;
}): ReactElement {
  if (report === null) {
    return (
      <td
        className={`${columnClass('serenity')} ${NUMERIC_CELL} ${MISSING_CELL}`}
      >
        {MISSING}
      </td>
    );
  }
  const passed = report.score >= report.threshold;
  return (
    <td
      className={`${columnClass('serenity')} ${NUMERIC_CELL} fd-serenity`}
      data-label="Serenity"
      data-tone={passed ? 'success' : 'warning'}
    >
      <FigureText
        text={
          passed
            ? String(report.score)
            : `${String(report.score)} below threshold`
        }
      />
    </td>
  );
}
