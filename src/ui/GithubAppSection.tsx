import { allDefined } from './maybe.ts';
import { type ReactElement, type RefObject, useId, useRef } from 'react';
import { Answer } from './components/Answer.tsx';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { described } from './automation-fields.tsx';
import type {
  GithubAppSources,
  MaybeGithubAppSources,
} from './github-app-api.ts';
import {
  type AppSectionState,
  type CreateForm,
  type ForgetControl,
  type SubmitManifest,
  useCreateForm,
  useForget,
  useGithubApp,
} from './github-app-state.ts';
import {
  APP_LOADING,
  APP_NO_KEY,
  CREATE_APP,
  GITHUB_APP,
  GITHUB_APP_HINT,
  GITHUB_APP_ID,
  ORGANIZATION,
  ORGANIZATION_HINT,
  PREPARING,
  returnLineOf,
} from './github-app-view.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { ForgetDialog, GithubAppDetails } from './GithubAppDetails.tsx';
import { useFocusRequest, useOnce } from './hooks.ts';
import { useHashScroll } from './use-questions-block.ts';
import './invitations.css';
import './projects.css';
import './setup-page.css';

export type { GithubAppSources, MaybeGithubAppSources };

export interface GithubAppSectionProps extends GithubAppSources {
  returned?: string | undefined;
  onDismissReturn?: (() => void) | undefined;
  onChanged?: (() => void) | undefined;
  scrollOnce?: (() => boolean) | undefined;
  submitManifest?: SubmitManifest | undefined;
  locked?: boolean | undefined;
}

function useScrolledTo(
  pageScrollOnce: (() => boolean) | undefined,
): RefObject<HTMLDivElement | null> {
  const section = useRef<HTMLDivElement>(null);
  const ownScrollOnce = useOnce();
  useHashScroll(section, pageScrollOnce ?? ownScrollOnce, true, GITHUB_APP_ID);
  return section;
}

function ReturnLine({
  returned,
  state,
}: {
  returned: string | undefined;
  state: AppSectionState;
}): ReactElement {
  const line = returnLineOf(returned);
  const alreadyShown =
    (line?.sameAs === 'no-key' &&
      state.status === 'none' &&
      state.keyMissing) ||
    (line?.sameAs === 'unreachable' && state.status === 'unreachable');
  const shownLine = alreadyShown ? undefined : line;
  return (
    <Answer
      className={
        shownLine === undefined
          ? 'fd-github-app-return'
          : `fd-github-app-return fd-github-app-return-${shownLine.tone}`
      }
      role="status"
      text={shownLine?.text}
    />
  );
}

function CreateApp({
  form,
  keyMissing,
  locked,
}: {
  form: CreateForm;
  keyMissing: boolean;
  locked: boolean;
}): ReactElement {
  const fieldId = `${useId()}-owner`;
  return (
    <form
      className="fd-project-settings-form"
      noValidate
      aria-busy={form.preparing}
      onSubmit={(event) => void form.submit(event)}
    >
      <div className="fd-setup-field">
        <label htmlFor={fieldId}>{ORGANIZATION}</label>
        <input
          ref={form.field}
          id={fieldId}
          name="owner"
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={form.owner}
          {...described(fieldId, form.errors.owner, true)}
          onChange={(event) => {
            form.change(event.currentTarget.value);
          }}
        />
        <p id={`${fieldId}-hint`} className="fd-setup-hint fd-token-hint">
          {ORGANIZATION_HINT}
        </p>
        <p id={`${fieldId}-error`} className="fd-setup-error" role="alert">
          {form.errors.owner}
        </p>
      </div>
      <div className="fd-project-settings-actions fd-git-host-actions">
        <button
          type="submit"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={keyMissing || locked || form.preparing}
        >
          <ButtonLabel
            label={CREATE_APP}
            waitingLabel={PREPARING}
            waiting={form.preparing}
          />
        </button>
      </div>
      <Answer
        className="fd-setup-error fd-project-settings-missing"
        text={form.errors.form}
      />
    </form>
  );
}

function SectionBody({
  state,
  form,
  forget,
  locked,
}: {
  state: AppSectionState;
  form: CreateForm;
  forget: ForgetControl;
  locked: boolean;
}): ReactElement {
  if (state.status === 'loading') {
    return <p className="fd-github-app-line">{APP_LOADING}</p>;
  }
  if (state.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (state.status === 'app') {
    return <GithubAppDetails app={state.app} forget={forget} locked={locked} />;
  }
  return (
    <>
      {state.keyMissing && (
        <p className="fd-setup-hint fd-git-host-no-key">{APP_NO_KEY}</p>
      )}
      <CreateApp form={form} keyMissing={state.keyMissing} locked={locked} />
    </>
  );
}

export function GithubAppSection({
  loadGithubApp,
  startGithubApp,
  forgetGithubApp,
  returned,
  onDismissReturn,
  onChanged,
  scrollOnce,
  submitManifest,
  locked = false,
}: GithubAppSectionProps): ReactElement {
  const section = useScrolledTo(scrollOnce);
  const data = useGithubApp(loadGithubApp);
  const { state } = data;
  const dismissReturn = (): void => {
    onDismissReturn?.();
  };
  const field = useRef<HTMLInputElement | null>(null);
  const focusField = useFocusRequest(field);
  const keyMissing = state.status === 'none' && state.keyMissing;
  const form = useCreateForm(
    { startGithubApp, keyMissing, locked, data, dismissReturn, submitManifest },
    field,
  );
  const forget = useForget(forgetGithubApp, () => {
    data.forgotten();
    dismissReturn();
    onChanged?.();
    focusField();
  });
  return (
    <div
      className="fd-card fd-invitations fd-github-app"
      id={GITHUB_APP_ID}
      ref={section}
    >
      <h2 className="fd-card-heading">{GITHUB_APP}</h2>
      <p className="fd-setup-hint fd-card-hint">{GITHUB_APP_HINT}</p>
      <ReturnLine returned={returned} state={state} />
      <div className="fd-github-app-body">
        <SectionBody
          state={state}
          form={form}
          forget={forget}
          locked={locked}
        />
      </div>
      <ForgetDialog forget={forget} />
    </div>
  );
}

export function GithubAppSlot({
  sources,
  ...props
}: {
  sources: MaybeGithubAppSources;
} & Omit<GithubAppSectionProps, keyof GithubAppSources>):
  ReactElement | undefined {
  if (
    !allDefined<GithubAppSources>(sources, {
      loadGithubApp: true,
      startGithubApp: true,
      forgetGithubApp: true,
    })
  ) {
    return undefined;
  }
  return (
    <GithubAppSection
      loadGithubApp={sources.loadGithubApp}
      startGithubApp={sources.startGithubApp}
      forgetGithubApp={sources.forgetGithubApp}
      {...props}
    />
  );
}
