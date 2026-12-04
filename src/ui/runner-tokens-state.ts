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
    `runner-tokens:${String(version)}`,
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

export function useNewToken(
  create: CreateRunnerToken,
  onCreated: () => void,
  field: RefObject<HTMLInputElement | null>,
): NewTokenForm {
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [sending, setSending] = useState(false);
  const [created, setCreated] = useState<CreatedRunnerToken>();
  const busy = useRef(false);

  function refuse(message: string): void {
    setError(message);
    field.current?.focus();
  }

  async function send(valid: string): Promise<CreateTokenOutcome> {
    busy.current = true;
    setSending(true);
    const outcome = await create(valid);
    busy.current = false;
    setSending(false);
    return outcome;
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current) return;
    setError(undefined);
    setFormError(undefined);
    const valid = runnerTokenName(name);
    if (valid === undefined) {
      refuse(RUNNER_TOKEN_NAME_ERROR);
      return;
    }
    const outcome = await send(valid);
    if (outcome.status === 'created') {
      setCreated(outcome.token);
      onCreated();
      return;
    }
    if (outcome.status === 'invalid') {
      refuse(outcome.message);
      return;
    }
    if (outcome.stored === true) onCreated();
    setFormError(outcome.message);
  }

  return {
    name,
    change: setName,
    error,
    formError,
    sending,
    created,
    submit,
  };
}
