import type { ReactElement } from 'react';
import {
  type CollectionFailure,
  type MissingToken,
  failureMessage,
} from '../git-host/types.ts';
import { projectText } from '../projects/label.ts';
import type { MissingFactory } from '../projects/types.ts';
import {
  type WarningMessage,
  WarningBanner,
} from './components/WarningBanner.tsx';
import { type RenderLink, renderAnchor } from './components/link.ts';

export interface FactoryBannerProps {
  missing: MissingFactory[];
  failures?: CollectionFailure[];
  missingTokens?: MissingToken[];
  renderLink?: RenderLink;
}

function missingMessage(project: MissingFactory): WarningMessage {
  const label = projectText(project.project, project.name);
  return {
    key: `factory ${project.project}`,
    text: (
      <span title={label.title}>
        Factory configuration not found for {label.text}: {project.factoryFile}.
        Its data is kept, but new sessions are no longer read.
      </span>
    ),
  };
}

function failureLine(failure: CollectionFailure): WarningMessage {
  const label = projectText(failure.project, failure.name);
  return {
    key: `git-host ${failure.project}`,
    text: (
      <span title={label.title}>
        {failureMessage({ ...failure, name: label.text })}
      </span>
    ),
  };
}

function missingTokenLine(
  { project, name }: MissingToken,
  renderLink: RenderLink,
): WarningMessage {
  return {
    key: `token ${project}`,
    text: (
      <span>
        No git host token for{' '}
        {renderLink({
          href: `/projects/${encodeURIComponent(project)}`,
          children: name,
        })}
        : set one in its settings.
      </span>
    ),
  };
}

export function FactoryBanner({
  missing,
  failures = [],
  missingTokens = [],
  renderLink = renderAnchor,
}: FactoryBannerProps): ReactElement {
  return (
    <WarningBanner
      label="Factory configuration"
      messages={[
        ...missing.map(missingMessage),
        ...failures.map(failureLine),
        ...missingTokens.map((row) => missingTokenLine(row, renderLink)),
      ]}
    />
  );
}
