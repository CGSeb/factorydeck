import type { ReactElement } from 'react';
import { Answer } from './components/Answer.tsx';
import { Dialog } from './components/Dialog.tsx';
import { formatDateTime } from './format.ts';
import type { AppInstallation, GithubApp } from './github-app-api.ts';
import type { ForgetControl } from './github-app-state.ts';
import {
  FORGET_APP,
  FORGETTING,
  FORGET_TEXT,
  INSTALLED_ON,
  INSTALL_ON_GITHUB,
  NOT_INSTALLED,
  UNKNOWN_ACCOUNT,
  forgetQuestion,
  installationLine,
  ownedBy,
} from './github-app-view.ts';
import { formatAddedDate } from './projects-view.ts';
import { NewTabLink } from './TokenLink.tsx';
import './projects.css';

function CreatedLine({ app }: { app: GithubApp }): ReactElement {
  const at = app.createdAt;
  return (
    <p className="fd-github-app-line">
      Created on{' '}
      <time dateTime={at} title={formatDateTime(at)}>
        {formatAddedDate(at)}
      </time>
      {app.createdBy === null ? '' : ` by ${app.createdBy.name}`}
    </p>
  );
}

function InstallationItem({
  installation,
}: {
  installation: AppInstallation;
}): ReactElement {
  return (
    <li>
      <NewTabLink href={installation.settingsUrl}>
        {installation.account ?? UNKNOWN_ACCOUNT}
      </NewTabLink>
      {installationLine(installation)}
    </li>
  );
}

function Installations({ app }: { app: GithubApp }): ReactElement {
  const { installations } = app;
  if (installations === null) {
    return <p className="fd-github-app-error">{app.installationsError}</p>;
  }
  if (installations.length === 0) {
    return <p className="fd-github-app-line">{NOT_INSTALLED}</p>;
  }
  return (
    <ul className="fd-github-app-installations">
      {installations.map((installation) => (
        <InstallationItem key={installation.id} installation={installation} />
      ))}
    </ul>
  );
}

export function GithubAppDetails({
  app,
  forget,
  locked = false,
}: {
  app: GithubApp;
  forget: ForgetControl;
  locked?: boolean;
}): ReactElement {
  return (
    <>
      <p className="fd-github-app-line">
        <NewTabLink href={app.htmlUrl}>{app.name}</NewTabLink>
        {ownedBy(app.owner.login)}
      </p>
      <CreatedLine app={app} />
      <h3 className="fd-github-app-label">{INSTALLED_ON}</h3>
      <Installations app={app} />
      <div className="fd-project-settings-actions fd-git-host-actions">
        <NewTabLink
          href={app.installUrl}
          className="fd-control fd-dialog-button"
          primary
        >
          {INSTALL_ON_GITHUB}
        </NewTabLink>
        <button
          type="button"
          className="fd-control fd-dialog-button"
          disabled={locked}
          onClick={() => {
            forget.open(app.name);
          }}
        >
          {FORGET_APP}
        </button>
      </div>
    </>
  );
}

export function ForgetDialog({
  forget,
}: {
  forget: ForgetControl;
}): ReactElement | undefined {
  const { removal } = forget;
  if (removal === undefined) return undefined;
  const forgetting = removal.state === 'forgetting';
  return (
    <Dialog
      title={forgetQuestion(removal.name)}
      text={FORGET_TEXT}
      cancelLabel="Cancel"
      onCancel={forget.close}
      danger={{
        label: FORGET_APP,
        waitingLabel: FORGETTING,
        waiting: forgetting,
        onClick: () => void forget.confirm(),
        disabled: forgetting,
      }}
    >
      {removal.state === 'failed' ? (
        <Answer className="fd-dialog-message" text={removal.message} />
      ) : undefined}
    </Dialog>
  );
}
