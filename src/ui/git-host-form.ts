import {
  type FormEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { CHOOSE_GIT_HOST } from '../team/git-host-kind.ts';
import type {
  GitHostField,
  GitHostKind,
  RemoveToken,
  SaveToken,
  SaveTokenOutcome,
  TokenInput,
} from './git-host-token-api.ts';
import { checkedMessage, readOnlyHost, warningOf } from './git-host-view.ts';
import type { ListedProject } from './projects-api.ts';
import { noLongerThere } from './projects-view.ts';

export type HostChoice = GitHostKind | '';

export type GitHostErrors = Partial<Record<GitHostField | 'form', string>>;

export type TokenRemoval =
  { state: 'idle' | 'removing' } | { state: 'failed'; message: string };

export interface GitHostInputs {
  token: RefObject<HTMLInputElement | null>;
  gitHost: RefObject<HTMLButtonElement | null>;
}

export interface GitHostForm {
  readOnly: GitHostKind | undefined;
  token: string;
  host: HostChoice;
  changed: boolean;
  keyMissing: boolean;
  canSave: boolean;
  canRemove: boolean;
  checking: boolean;
  checked: string | undefined;
  warning: string | undefined;
  errors: GitHostErrors;
  removal: TokenRemoval | undefined;
  changeToken: (value: string) => void;
  changeHost: (value: HostChoice) => void;
  save: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  openRemoval: () => void;
  closeRemoval: () => void;
  confirmRemoval: () => Promise<void>;
}

export interface GitHostSources {
  saveToken: SaveToken;
  removeToken: RemoveToken;
}

export function hostChoice(value: string): HostChoice {
  return value === 'github' || value === 'gitlab' ? value : '';
}

function errorsOf(
  outcome: Extract<
    SaveTokenOutcome,
    { status: 'invalid' | 'missing' | 'failed' }
  >,
  project: ListedProject,
): GitHostErrors {
  if (outcome.status === 'invalid') return { [outcome.field]: outcome.message };
  if (outcome.status === 'missing')
    return { form: noLongerThere(project.name) };
  return { form: outcome.message };
}

function withoutToken(project: ListedProject): ListedProject {
  return {
    ...project,
    tokenSet: false,
    tokenSetAt: null,
    tokenSetBy: null,
    tokenSource: null,
  };
}

function useFocusRequest(
  target: RefObject<HTMLInputElement | null>,
): () => void {
  const [request, setRequest] = useState(0);
  useEffect(() => {
    if (request > 0) target.current?.focus();
  }, [request, target]);
  return () => {
    setRequest((previous) => previous + 1);
  };
}

function useLatest<T>(value: T): RefObject<T> {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  return latest;
}

function useRemoval(
  latest: RefObject<ListedProject>,
  removeToken: RemoveToken,
  onSaved: (project: ListedProject) => void,
  onRemoved: () => void,
) {
  const [removal, setRemoval] = useState<TokenRemoval>();
  const inFlight = useRef(false);
  async function confirmRemoval(): Promise<void> {
    if (inFlight.current) return;
    inFlight.current = true;
    setRemoval({ state: 'removing' });
    const outcome = await removeToken(latest.current.id);
    inFlight.current = false;
    if (outcome.status === 'removed') {
      setRemoval(undefined);
      onSaved(withoutToken(latest.current));
      onRemoved();
      return;
    }
    const failed: TokenRemoval = {
      state: 'failed',
      message:
        outcome.status === 'missing'
          ? noLongerThere(latest.current.name)
          : outcome.message,
    };
    setRemoval((current) => (current === undefined ? undefined : failed));
  }
  return {
    removal,
    openRemoval: () => {
      setRemoval({ state: inFlight.current ? 'removing' : 'idle' });
    },
    closeRemoval: () => {
      setRemoval(undefined);
    },
    confirmRemoval,
  };
}

export interface GitHostFormOptions {
  project: ListedProject;
  secretKey: boolean;
  fallback?: string | undefined;
  reload?: (() => void) | undefined;
  sources: GitHostSources;
  onSaved: (project: ListedProject) => void;
  inputs: GitHostInputs;
}

interface TokenEdits {
  token: string;
  host: HostChoice;
  readOnly: GitHostKind | undefined;
  hostChanged: boolean;
  checked: string | undefined;
  warning: string | undefined;
  setChecked: (checked: string | undefined, warning?: string) => void;
  changeToken: (value: string) => void;
  changeHost: (value: HostChoice) => void;
  clearSent: (sent: { token: string; host: HostChoice }) => void;
}

function useTokenEdits(project: ListedProject): TokenEdits {
  const [token, setToken] = useState('');
  const [hostEdit, setHostEdit] = useState<HostChoice>();
  const [checked, setCheckedState] = useState<{
    text: string;
    warning: string | undefined;
  }>();
  const setChecked = (text: string | undefined, warning?: string): void => {
    setCheckedState(text === undefined ? undefined : { text, warning });
  };
  const readOnly = readOnlyHost(project.remote);
  const stored: HostChoice = project.gitHost ?? '';
  const host = hostEdit ?? stored;
  return {
    token,
    host,
    readOnly,
    hostChanged: readOnly === undefined && host !== stored,
    checked: checked?.text,
    warning: checked?.warning,
    setChecked,
    changeToken: (value) => {
      setToken(value);
      setChecked(undefined);
    },
    changeHost: (value) => {
      setHostEdit(value);
      setChecked(undefined);
    },
    clearSent: (sent) => {
      setToken((current) => (current === sent.token ? '' : current));
      setHostEdit((current) => (current === sent.host ? undefined : current));
    },
  };
}

function tokenInput({ token, host, readOnly }: TokenEdits): TokenInput {
  return {
    token: token.trim(),
    ...(readOnly === undefined && host !== '' ? { gitHost: host } : {}),
  };
}

function useTokenSave(
  { project, sources, onSaved, inputs }: GitHostFormOptions,
  edits: TokenEdits,
  latest: RefObject<ListedProject>,
) {
  const [errors, setErrors] = useState<GitHostErrors>({});
  const [checking, setChecking] = useState(false);
  const [noKeyFor, setNoKeyFor] = useState<ListedProject>();
  const busy = useRef(false);
  function settle(outcome: SaveTokenOutcome, sent: TokenEdits): void {
    if (outcome.status === 'saved') {
      edits.clearSent(sent);
      onSaved({ ...latest.current, ...outcome.token, tokenSource: 'project' });
      edits.setChecked(
        checkedMessage(outcome.defaultBranch),
        warningOf(outcome.writeAccess, outcome.token.gitHost ?? sent.readOnly),
      );
      return;
    }
    if (outcome.status === 'no-key') {
      setNoKeyFor(project);
      return;
    }
    setErrors(errorsOf(outcome, project));
    if (outcome.status === 'invalid') inputs[outcome.field].current?.focus();
  }
  async function send(): Promise<void> {
    if (edits.readOnly === undefined && edits.host === '') {
      setErrors({ gitHost: CHOOSE_GIT_HOST });
      edits.setChecked(undefined);
      inputs.gitHost.current?.focus();
      return;
    }
    busy.current = true;
    setChecking(true);
    setErrors({});
    edits.setChecked(undefined);
    const outcome = await sources.saveToken(project.id, tokenInput(edits));
    busy.current = false;
    setChecking(false);
    settle(outcome, edits);
  }
  return {
    errors,
    checking,
    noKeyFor,
    busy,
    send,
    clearErrors: () => {
      setErrors({});
    },
  };
}

export function useGitHostForm(options: GitHostFormOptions): GitHostForm {
  const { project, secretKey, fallback, sources, onSaved, inputs } = options;
  const latest = useLatest(project);
  const edits = useTokenEdits(project);
  const saving = useTokenSave(options, edits, latest);
  const focusToken = useFocusRequest(inputs.token);
  const [removedFrom, setRemovedFrom] = useState<ListedProject>();
  const removal = useRemoval(
    latest,
    sources.removeToken,
    (cleared) => {
      if (options.reload === undefined) {
        onSaved(
          fallback === undefined
            ? cleared
            : { ...cleared, tokenSource: 'default' },
        );
        return;
      }
      setRemovedFrom(latest.current);
      options.reload();
    },
    () => {
      edits.setChecked(undefined);
      saving.clearErrors();
      focusToken();
    },
  );
  const keyMissing = !secretKey || saving.noKeyFor === project;
  const canSave = edits.token.trim() !== '' && !saving.checking && !keyMissing;
  return {
    readOnly: edits.readOnly,
    token: edits.token,
    host: edits.host,
    changed: edits.token !== '' || edits.hostChanged,
    keyMissing,
    canSave,
    canRemove: project.tokenSet && !saving.checking && removedFrom !== project,
    checking: saving.checking,
    checked: edits.checked,
    warning: edits.warning,
    errors: saving.errors,
    ...removal,
    changeToken: edits.changeToken,
    changeHost: edits.changeHost,
    save: async (event) => {
      event.preventDefault();
      if (saving.busy.current || !canSave) return;
      await saving.send();
    },
  };
}
