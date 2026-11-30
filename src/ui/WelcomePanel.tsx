import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import type { AccountView } from './components/Sidebar.tsx';
import { EmptyState, type EmptyStateStep } from './components/EmptyState.tsx';
import { counted } from './projects-view.ts';
import './WelcomePanel.css';

export interface WelcomePanelProps {
  viewer: AccountView;
  hasProject: boolean;
  pendingRemoteCount: number;
  projectsHref: string;
  origin?: string | undefined;
}

type Reader = 'loading' | 'manager' | 'developer';

function readerOf(viewer: AccountView): Reader {
  if (viewer.status === 'loading') return 'loading';
  return viewer.status === 'account' && viewer.account.role === 'manager'
    ? 'manager'
    : 'developer';
}

function projectsAnchor(
  reader: Reader,
  href: string,
  label: string,
): ReactElement {
  return reader === 'loading' ? (
    <span>{label}</span>
  ) : (
    <Link to={href}>{label}</Link>
  );
}

function pendingLine(
  reader: Reader,
  count: number,
  projectsHref: string,
): ReactNode | undefined {
  if (count === 0) return undefined;
  return (
    <>
      Sessions arrived from {counted(count, 'remote')} not added yet.{' '}
      {projectsAnchor(reader, projectsHref, 'Review them')}
    </>
  );
}

function connectSteps(origin: string): readonly EmptyStateStep[] {
  return [
    {
      key: 'install',
      content: (
        <>
          Install the CLI (Node 22 or later):{' '}
          <code>npm install -g factorydeck</code>
        </>
      ),
    },
    {
      key: 'login',
      content: (
        <>
          Log in to this instance: <code>factorydeck login {origin}</code>
        </>
      ),
    },
    {
      key: 'hooks',
      content: (
        <>
          Send your sessions after each agent turn:{' '}
          <code>factorydeck hooks install</code>
        </>
      ),
    },
  ];
}

function ConnectMachine({
  reader,
  line,
  origin,
}: {
  reader: Reader;
  line: ReactNode | undefined;
  origin: string;
}): ReactElement {
  return (
    <EmptyState
      eyebrow="No session yet"
      title="Connect your machine"
      subtitle={reader === 'developer' ? undefined : line}
      reserve={reader === 'loading' ? 'subtitle' : undefined}
      steps={connectSteps(origin)}
      note={
        <>
          A project sends here once its <code>docs/agents/factory.yml</code>,
          committed in the repository, holds{' '}
          <code>dashboard: url: {origin}</code>. One person adds it with{' '}
          <code>/setup-factory</code> (dashboard option) and commits it; whoever
          clones the project afterwards has nothing to do.
        </>
      }
      footnote="Sessions show here once a machine sends them."
    />
  );
}

function FirstProject({
  reader,
  line,
  projectsHref,
}: {
  reader: Reader;
  line: ReactNode | undefined;
  projectsHref: string;
}): ReactElement {
  if (reader === 'developer') {
    return (
      <EmptyState
        eyebrow="No project yet"
        title="Waiting for a project"
        text="A manager adds the team's projects. Ask one to add yours."
      />
    );
  }
  return (
    <EmptyState
      eyebrow="No project yet"
      title="Add your first project"
      subtitle={line}
      text="FactoryDeck shows the projects your team adds by their git remote. Add the first one to start."
      action={projectsAnchor(reader, projectsHref, 'Add a project')}
      reserve={reader === 'loading' ? 'heading' : undefined}
    />
  );
}

export function WelcomePanel({
  viewer,
  hasProject,
  pendingRemoteCount,
  projectsHref,
  origin = window.location.origin,
}: WelcomePanelProps): ReactElement {
  const reader = readerOf(viewer);
  const line = pendingLine(reader, pendingRemoteCount, projectsHref);
  return hasProject ? (
    <ConnectMachine reader={reader} line={line} origin={origin} />
  ) : (
    <FirstProject reader={reader} line={line} projectsHref={projectsHref} />
  );
}
