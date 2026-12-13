import type { ReactElement } from 'react';
import type { RenderLink } from './components/link.ts';
import { formatDateTime } from './format.ts';
import { GITHUB_APP, GITHUB_APP_HREF } from './github-app-view.ts';
import { NO_TOKEN, defaultTokenHostOf, tokenSetBy } from './git-host-view.ts';
import type { ListedProject } from './projects-api.ts';
import { formatAddedDate } from './projects-view.ts';
import './components/layout.css';
import './projects.css';

export interface DefaultTokenLink {
  href: string;
  renderLink: RenderLink;
  appHref?: string | undefined;
}

function NoOwnToken({
  project,
  link,
}: {
  project: ListedProject;
  link: DefaultTokenLink;
}): ReactElement {
  const host = defaultTokenHostOf(project.remote);
  if (host === undefined) return <>{NO_TOKEN}</>;
  if (project.tokenSource === 'app') {
    return (
      <>
        Uses the{' '}
        {link.renderLink({
          href: link.appHref ?? GITHUB_APP_HREF,
          className: 'fd-panel-link',
          children: GITHUB_APP,
        })}
      </>
    );
  }
  const usesDefault = project.tokenSource === 'default';
  const anchor = link.renderLink({
    href: link.href,
    className: 'fd-panel-link',
    children: usesDefault ? 'default token' : 'set a default token',
  });
  if (usesDefault)
    return (
      <>
        Uses the {anchor} of {host}
      </>
    );
  return (
    <>
      <span>{NO_TOKEN}</span> · or {anchor}
    </>
  );
}

export function TokenStateLine({
  project,
  link,
}: {
  project: ListedProject;
  link: DefaultTokenLink;
}): ReactElement {
  const at = project.tokenSetAt;
  return (
    <p className="fd-git-host-state">
      {project.tokenSet && at !== null ? (
        <>
          Token set on{' '}
          <time dateTime={at} title={formatDateTime(at)}>
            {formatAddedDate(at)}
          </time>
          {tokenSetBy(project)}
        </>
      ) : (
        <NoOwnToken project={project} link={link} />
      )}
    </p>
  );
}
