import {
  type FormEvent,
  type RefObject,
  useCallback,
  useRef,
  useState,
} from 'react';
import {
  RUNNER_TOKEN_NAME_ERROR,
  runnerTokenName,
} from '../runners/runner-token-types.ts';
import type { ProjectsChoice } from './projects-choice-state.ts';
import type {
  CreateRunnerToken,
  CreateTokenOutcome,
  CreatedRunnerToken,
  LoadRunnerTokens,
  RunnerTokenItem,
  RunnerTokensView,
} from './runner-tokens-api.ts';
import { useRefreshing } from './skills-api.ts';

export function useRunnerTokens(
  load: LoadRunnerTokens,
  refreshSeconds: number,
  outside = 0,
): {
  view: RunnerTokensView | undefined;
  tokens: readonly RunnerTokenItem[];
  removed: (id: number) => void;
  reload: () => void;
} {
  const [version, setVersion] = useState(0);
  const stopped = useRef(false);
  const lastTokens = useRef<readonly RunnerTokenItem[]>([]);
  const [gone, setGone] = useState<ReadonlySet<number>>(new Set());
  const every = useRef(refreshSeconds);
  every.current = refreshSeconds;
  const loaded = useRefreshing(
    `runner-tokens:${String(version)}:${String(outside)}`,
    async () => {
      const next = await load();
      return next === undefined
        ? undefined
        : { view: next, refreshSeconds: every.current };
    },
    'runner-tokens',
    ({ view: next }) => next.status !== 'forbidden',
  );
  stopped.current = loaded?.view.status === 'forbidden';
  if (loaded?.view.status === 'ok') lastTokens.current = loaded.view.tokens;
  const tokens = lastTokens.current.filter(({ id }) => !gone.has(id));
  const view =
    loaded?.view.status === 'ok' ? { ...loaded.view, tokens } : loaded?.view;
  const reload = useCallback(() => {
    if (!stopped.current) setVersion((previous) => previous + 1);
  }, []);
  const removed = useCallback((id: number) => {
    setGone((previous) => new Set([...previous, id]));
    if (!stopped.current) setVersion((previous) => previous + 1);
  }, []);
  return { view, tokens, removed, reload };
}

export interface NewTokenForm {
  name: string;
  change: (name: string) => void;
  error: string | undefined;
  formError: string | undefined;
  sending: boolean;
  created: CreatedRunnerToken | undefined;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

type Checked =
  | { ok: true; name: string; projects: 'all' | number[] }
  | { ok: false; nameInvalid: boolean };

function check(name: string, choice: ProjectsChoice): Checked {
  const valid = runnerTokenName(name);
  const projects = choice.value();
  if (valid !== undefined && projects !== undefined) {
    return {
      ok: true,
      name: valid,
      projects: projects === 'same' ? 'all' : projects,
    };
  }
  choice.refuseEmpty();
  return { ok: false, nameInvalid: valid === undefined };
}

function useSending(): {
  sending: boolean;
  busy: RefObject<boolean>;
  run: <T>(work: () => Promise<T>) => Promise<T>;
} {
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  async function run<T>(work: () => Promise<T>): Promise<T> {
    busy.current = true;
    setSending(true);
    const result = await work();
    busy.current = false;
    setSending(false);
    return result;
  }
  return { sending, busy, run };
}

export function useNewToken(
  create: CreateRunnerToken,
  onCreated: () => void,
  field: RefObject<HTMLInputElement | null>,
  choice: ProjectsChoice,
): NewTokenForm {
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [created, setCreated] = useState<CreatedRunnerToken>();
  const { sending, busy, run } = useSending();

  function refuse(message: string): void {
    setError(message);
    field.current?.focus();
  }

  function settle(outcome: CreateTokenOutcome): void {
    if (outcome.status === 'created') {
      setCreated(outcome.token);
      onCreated();
    } else if (outcome.status === 'invalid') {
      if (outcome.field !== 'projects') return refuse(outcome.message);
      choice.setError(outcome.message);
      choice.trigger.current?.focus();
    } else {
      if (outcome.stored === true) onCreated();
      setFormError(outcome.message);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current || choice.blocked) return;
    setError(undefined);
    setFormError(undefined);
    choice.setError(undefined);
    const checked = check(name, choice);
    if (!checked.ok) {
      if (checked.nameInvalid) refuse(RUNNER_TOKEN_NAME_ERROR);
      else choice.trigger.current?.focus();
      return;
    }
    settle(await run(() => create(checked.name, checked.projects)));
  }

  return { name, change: setName, error, formError, sending, created, submit };
}
