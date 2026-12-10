import type { ReactElement } from 'react';
import { Link } from 'react-router';
import type { FeatureBlocker } from '../features/types.ts';
import { displayReference } from '../issues/reference.ts';
import type { Period } from '../overview/types.ts';
import { BuildControl, BuildMessage, shownJob } from './BuildControl.tsx';
import { StageBadge } from './components/StageBadge.tsx';
import { NOT_COLLECTED, waitingOfReferences } from './components/waiting-on.ts';
import { featurePath } from './features-api.ts';
import { issueAction } from './issue-build.ts';
import type { Builds } from './use-builds.ts';
import './components/waiting.css';

export interface WaitingBlockersProps {
  project: string;
  blockers: readonly FeatureBlocker[];
  period: Period;
  builds: Builds;
}

type KnownBlocker = Exclude<FeatureBlocker, { state: 'unknown' }>;

function Reference({ reference }: { reference: string }): ReactElement {
  return (
    <span className="fd-waiting-line-ref">{displayReference(reference)}</span>
  );
}

function LineEnd({
  project,
  blocker,
  builds,
}: {
  project: string;
  blocker: KnownBlocker;
  builds: Builds;
}): ReactElement {
  const issue = { project, reference: blocker.reference };
  const action = issueAction(
    { issue: { status: 'found' }, kind: blocker.kind, job: blocker.job },
    blocker.stage,
  );
  const job = shownJob(builds, issue, blocker.job);
  if (job === null && (action === null || !builds.can)) {
    return <StageBadge stage={blocker.stage} />;
  }
  return (
    <BuildControl
      issue={issue}
      job={blocker.job}
      action={action}
      waiting={waitingOfReferences(blocker.waitingOn)}
      builds={builds}
      variant="card"
    />
  );
}

function WaitingLine({
  project,
  blocker,
  period,
  builds,
}: {
  project: string;
  blocker: FeatureBlocker;
  period: Period;
  builds: Builds;
}): ReactElement {
  if (blocker.state === 'unknown') {
    return (
      <li className="fd-waiting-line">
        <span className="fd-waiting-line-text">
          <Reference reference={blocker.reference} />
          {' · '}
          <span data-muted="">{NOT_COLLECTED}</span>
        </span>
      </li>
    );
  }
  return (
    <li className="fd-waiting-line">
      <span className="fd-waiting-line-main">
        <Link
          className="fd-waiting-line-link"
          to={featurePath(
            { project, reference: blocker.reference, kind: blocker.kind },
            { period },
          )}
        >
          <Reference reference={blocker.reference} /> {blocker.title}
        </Link>
        <LineEnd project={project} blocker={blocker} builds={builds} />
      </span>
      <BuildMessage
        issue={{ project, reference: blocker.reference }}
        builds={builds}
        variant="card"
      />
    </li>
  );
}

export function WaitingBlockers({
  project,
  blockers,
  period,
  builds,
}: WaitingBlockersProps): ReactElement {
  return (
    <ul className="fd-waiting-lines">
      {blockers.map((blocker) => (
        <WaitingLine
          key={blocker.reference}
          project={project}
          blocker={blocker}
          period={period}
          builds={builds}
        />
      ))}
    </ul>
  );
}
