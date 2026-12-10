import type { RefusalReason, ReportMilestone } from '../git-host/types.ts';
import type { TimelineMilestone } from './components/IssueTimeline.tsx';
import { formatDateTime } from './format.ts';

const REASON_TEXT: Record<RefusalReason, string> = {
  'below-threshold': 'below threshold',
  'gates-failed': 'gates failed',
  'auto-merge-off': 'auto-merge off',
};

export function reportText(
  milestone: ReportMilestone,
): Omit<TimelineMilestone, 'id' | 'afterStep'> {
  const verdict = milestone.refused
    ? `merge refused: ${milestone.reasons.map((reason) => REASON_TEXT[reason]).join(', ')}`
    : 'merge allowed';
  const score = `Serenity ${String(milestone.score)}/100 (threshold ${String(milestone.threshold)})`;
  const dateTime = formatDateTime(milestone.at);
  const link = {
    href: milestone.request.url,
    text: `#${String(milestone.request.number)}`,
  };
  const body = milestone.body ?? null;
  return {
    tone: milestone.refused ? 'warning' : 'success',
    title: `${score} · ${verdict}`,
    detail: dateTime,
    link,
    ...(body === null
      ? {}
      : {
          report: {
            key: `${String(milestone.request.number)}@${milestone.at}`,
            title: score,
            dateTime,
            verdict,
            request: link,
            body,
            commentUrl: milestone.commentUrl ?? null,
          },
        }),
  };
}
