import {
  type FormEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  ForgetGithubApp,
  GithubApp,
  GithubAppRead,
  LoadGithubApp,
  StartGithubApp,
} from './github-app-api.ts';
import { postManifest } from './github-app-api.ts';
import { useRefreshing } from './skills-api.ts';

export type AppSectionState =
  | { status: 'loading' }
  | { status: 'unreachable' }
  | { status: 'none'; keyMissing: boolean }
  | { status: 'app'; app: GithubApp };

export interface GithubAppData {
  state: AppSectionState;
  reread: () => void;
  forgotten: () => void;
  noKey: () => void;
}

export function oneReadAtATime(load: LoadGithubApp): LoadGithubApp {
  let running: Promise<unknown> = Promise.resolve();
  return () => {
    const next = running.then(load, load);
    running = next.catch(() => undefined);
    return next;
  };
}

function stateOf(
  read: GithubAppRead | undefined,
  forgotten: boolean,
  noKeyFor: GithubAppRead | undefined,
): AppSectionState {
  if (read === undefined) return { status: 'loading' };
  if (read.status === 'unreachable') return { status: 'unreachable' };
  if (read.app === null || forgotten) {
    return { status: 'none', keyMissing: !read.secretKey || noKeyFor === read };
  }
  return { status: 'app', app: read.app };
}

export function useGithubApp(load: LoadGithubApp): GithubAppData {
  const [reader] = useState(() => oneReadAtATime(load));
  const hadData = useRef(false);
  const [version, setVersion] = useState(0);
  const [forgottenAt, setForgottenAt] = useState(0);
  const [noKeyFor, setNoKeyFor] = useState<GithubAppRead>();
  const loaded = useRefreshing(
    `github-app:${String(version)}`,
    async () => {
      const read = await reader();
      if (read === undefined) return undefined;
      if (read.status === 'ok') hadData.current = true;
      else if (hadData.current) return undefined;
      return { read, version, refreshSeconds: read.refreshSeconds };
    },
    'github-app',
  );
  const read = loaded?.read;
  const forgotten = loaded !== undefined && loaded.version < forgottenAt;
  return {
    state: stateOf(read, forgotten, noKeyFor),
    reread: () => {
      setVersion((current) => current + 1);
    },
    forgotten: () => {
      const next = version + 1;
      setForgottenAt(next);
      setVersion(next);
    },
    noKey: () => {
      setNoKeyFor(read);
    },
  };
}

export function useFocusRequest(
  target: RefObject<HTMLInputElement | null>,
): () => void {
  const [request, setRequest] = useState(0);
  useEffect(() => {
    if (request > 0) target.current?.focus();
  }, [request, target]);
  return useCallback(() => {
    setRequest((previous) => previous + 1);
  }, []);
}

export interface CreateErrors {
  owner?: string | undefined;
  form?: string | undefined;
}

export interface CreateForm {
  field: RefObject<HTMLInputElement | null>;
  owner: string;
  preparing: boolean;
  errors: CreateErrors;
  change: (value: string) => void;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

export type SubmitManifest = (action: string, manifest: string) => void;

export interface CreateOptions {
  startGithubApp: StartGithubApp;
  keyMissing: boolean;
  locked?: boolean;
  data: Pick<GithubAppData, 'reread' | 'noKey'>;
  dismissReturn: () => void;
  submitManifest?: SubmitManifest | undefined;
}

export function useCreateForm(
  {
    startGithubApp,
    keyMissing,
    locked = false,
    data,
    dismissReturn,
    submitManifest = postManifest,
  }: CreateOptions,
  field: RefObject<HTMLInputElement | null>,
): CreateForm {
  const [owner, setOwner] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [errors, setErrors] = useState<CreateErrors>({});
  const busy = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current || keyMissing || locked) return;
    busy.current = true;
    dismissReturn();
    setErrors({});
    setPreparing(true);
    const outcome = await startGithubApp(owner);
    busy.current = false;
    setPreparing(false);
    if (outcome.status === 'ready') {
      submitManifest(outcome.action, outcome.manifest);
    } else if (outcome.status === 'invalid') {
      setErrors({ owner: outcome.message });
      field.current?.focus();
    } else if (outcome.status === 'exists') {
      data.reread();
    } else if (outcome.status === 'no-key') {
      data.noKey();
    } else {
      setErrors({ form: outcome.message });
    }
  }
  return {
    field,
    owner,
    preparing,
    errors,
    change: (value) => {
      setOwner(value);
      dismissReturn();
    },
    submit,
  };
}

export type AppRemoval = { name: string } & (
  { state: 'idle' | 'forgetting' } | { state: 'failed'; message: string }
);

export interface ForgetControl {
  removal: AppRemoval | undefined;
  open: (name: string) => void;
  close: () => void;
  confirm: () => Promise<void>;
}

export function useForget(
  forgetGithubApp: ForgetGithubApp,
  onForgotten: () => void,
): ForgetControl {
  const [removal, setRemoval] = useState<AppRemoval>();
  const inFlight = useRef(false);
  async function confirm(): Promise<void> {
    if (inFlight.current || removal === undefined) return;
    inFlight.current = true;
    setRemoval({ name: removal.name, state: 'forgetting' });
    const outcome = await forgetGithubApp();
    inFlight.current = false;
    if (outcome.status === 'removed') {
      setRemoval(undefined);
      onForgotten();
      return;
    }
    const { message } = outcome;
    setRemoval(
      (current) => current && { name: current.name, state: 'failed', message },
    );
  }
  return {
    removal,
    open: (name) => {
      setRemoval({ name, state: inFlight.current ? 'forgetting' : 'idle' });
    },
    close: () => {
      setRemoval(undefined);
    },
    confirm,
  };
}
