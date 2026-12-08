import { Fragment, type ReactElement } from 'react';
import { formatDateTime } from './format.ts';
import type {
  OptionsLoad,
  ProjectTracker,
  ProjectTrackerFactory,
} from './project-tracker-api.ts';
import {
  ANY,
  CONNECTION_KEY,
  type StateLine,
  factoryValues,
  missingIn,
  missingWarning,
  optionsFailed,
  teamLine,
} from './project-tracker-view.ts';
import { formatAddedDate } from './projects-view.ts';
import './projects.css';

function OwnKey({ tracker }: { tracker: ProjectTracker }): ReactElement {
  const own = tracker.ownToken;
  if (own === null) return <>{CONNECTION_KEY}</>;
  return (
    <>
      Own key set on{' '}
      <time dateTime={own.setAt} title={formatDateTime(own.setAt)}>
        {formatAddedDate(own.setAt)}
      </time>
      {own.setBy === null ? '' : ` by ${own.setBy.name}`}
    </>
  );
}

export function ConnectionLines({
  tracker,
  connection,
}: {
  tracker: ProjectTracker;
  connection: string;
}): ReactElement {
  return (
    <dl className="fd-summary-list fd-tracker-lines">
      <dt>Connection</dt>
      <dd>{connection}</dd>
      <dt>Team</dt>
      <dd>{teamLine(tracker)}</dd>
      <dt>Linear project</dt>
      <dd>{tracker.project?.name ?? ANY}</dd>
      <dt>Label</dt>
      <dd>{tracker.label ?? ANY}</dd>
      <dt>Key</dt>
      <dd>
        <OwnKey tracker={tracker} />
      </dd>
    </dl>
  );
}

export function FactoryBlock({
  factory,
  lines,
  team,
  options,
}: {
  factory: ProjectTrackerFactory;
  lines: readonly StateLine[];
  team: string;
  options: OptionsLoad | undefined;
}): ReactElement {
  const missing = missingWarning(lines, team);
  return (
    <>
      <dl className="fd-summary-list fd-tracker-lines">
        {factoryValues(factory).map(({ term, value }) => (
          <Fragment key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
      <ul className="fd-tracker-states">
        {lines.map(({ key, text, missing }) => (
          <li key={key}>
            {text}
            {missing && (
              <span className="fd-tracker-missing"> · {missingIn(team)}</span>
            )}
          </li>
        ))}
      </ul>
      {options?.status === 'failed' && (
        <p className="fd-tracker-warning">{optionsFailed(options.message)}</p>
      )}
      {missing !== undefined && <p className="fd-tracker-warning">{missing}</p>}
    </>
  );
}
