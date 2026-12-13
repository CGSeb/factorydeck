import {
  type FormEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  DefaultToken,
  DefaultTokenHost,
  RemoveDefaultToken,
  SaveDefaultToken,
  SaveDefaultTokenOutcome,
} from './default-tokens-api.ts';
import type { TokenBlock } from './default-tokens-state.ts';
import { DEFAULT_TOKENS_ID, warningOf } from './git-host-view.ts';
import { useHashScroll } from './use-questions-block.ts';

export type BlockRemoval =
  | { state: 'idle' | 'removing'; projects: number }
  | { state: 'failed'; projects: number; message: string };

export interface BlockErrors {
  token?: string | undefined;
  form?: string | undefined;
}

export interface BlockProps {
  block: TokenBlock;
  keyMissing: boolean;
  locked?: boolean | undefined;
  saveDefaultToken: SaveDefaultToken;
  removeDefaultToken: RemoveDefaultToken;
  countProjects: (host: DefaultTokenHost) => Promise<number | undefined>;
  onSaved: (token: DefaultToken) => void;
  onRemoved: (host: DefaultTokenHost) => void;
  onNoKey: () => void;
  onTyped: (host: DefaultTokenHost, typed: boolean) => void;
}

export interface BlockRemovalControl {
  removal: BlockRemoval | undefined;
  open: () => void;
  close: () => void;
  confirm: () => Promise<void>;
}

export interface BlockForm {
  field: RefObject<HTMLInputElement | null>;
  token: string;
  checking: boolean;
  checked: boolean;
  warning: string | undefined;
  errors: BlockErrors;
  loaded: boolean;
  canSave: boolean;
  canRemove: boolean;
  removal: BlockRemovalControl;
  save: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  change: (value: string) => void;
}

function useFocusRequest(
  field: RefObject<HTMLInputElement | null>,
): () => void {
  const [request, setRequest] = useState(0);
  useEffect(() => {
    if (request > 0) field.current?.focus();
  }, [request, field]);
  return () => {
    setRequest((previous) => previous + 1);
  };
}

function useBlockRemoval(
  {
    block,
    removeDefaultToken,
    countProjects,
    onRemoved,
  }: Pick<
    BlockProps,
    'block' | 'removeDefaultToken' | 'countProjects' | 'onRemoved'
  >,
  afterRemoval: () => void,
): BlockRemovalControl {
  const [removal, setRemoval] = useState<BlockRemoval>();
  const inFlight = useRef(false);
  const { host } = block;
  async function confirm(): Promise<void> {
    if (removal === undefined || inFlight.current) return;
    inFlight.current = true;
    setRemoval({ state: 'removing', projects: removal.projects });
    const outcome = await removeDefaultToken(host);
    inFlight.current = false;
    if (outcome.status === 'removed') {
      setRemoval(undefined);
      onRemoved(host);
      afterRemoval();
      return;
    }
    const { message } = outcome;
    setRemoval(
      (current) =>
        current && { state: 'failed', projects: current.projects, message },
    );
  }
  return {
    removal,
    open: () => {
      setRemoval({
        state: inFlight.current ? 'removing' : 'idle',
        projects: block.entry?.projects ?? 0,
      });
      void countProjects(host).then((projects) => {
        if (projects === undefined) return;
        setRemoval((current) => current && { ...current, projects });
      });
    },
    close: () => {
      setRemoval(undefined);
    },
    confirm,
  };
}

function useReportTyped(
  host: DefaultTokenHost,
  typed: boolean,
  onTyped: BlockProps['onTyped'],
): void {
  useEffect(() => {
    onTyped(host, typed);
  }, [onTyped, host, typed]);
  useEffect(() => () => onTyped(host, false), [onTyped, host]);
}

interface Settle {
  sent: string;
  setToken: (change: (current: string) => string) => void;
  setChecked: (checked: boolean, warning?: string) => void;
  setErrors: (errors: BlockErrors) => void;
  field: RefObject<HTMLInputElement | null>;
}

function settle(
  outcome: SaveDefaultTokenOutcome,
  props: BlockProps,
  { sent, setToken, setChecked, setErrors, field }: Settle,
): void {
  if (outcome.status === 'saved') {
    setToken((current) => (current === sent ? '' : current));
    props.onSaved(outcome.token);
    setChecked(true, warningOf(outcome.writeAccess, props.block.gitHost));
    return;
  }
  if (outcome.status === 'invalid') {
    setErrors({ token: outcome.message });
    field.current?.focus();
    return;
  }
  if (outcome.status === 'no-key') props.onNoKey();
  setErrors({ form: outcome.message });
}

export function useBlockForm(props: BlockProps): BlockForm {
  const { block, keyMissing, saveDefaultToken, locked = false } = props;
  const field = useRef<HTMLInputElement | null>(null);
  const [token, setToken] = useState('');
  const [checking, setChecking] = useState(false);
  const [checked, setCheckedState] = useState<{
    warning: string | undefined;
  }>();
  const setChecked = (done: boolean, warning?: string): void => {
    setCheckedState(done ? { warning } : undefined);
  };
  const [errors, setErrors] = useState<BlockErrors>({});
  const busy = useRef(false);
  const focusField = useFocusRequest(field);
  const removal = useBlockRemoval(props, () => {
    setChecked(false);
    setErrors({});
    focusField();
  });
  useReportTyped(block.host, token !== '', props.onTyped);
  const loaded = block.entry !== undefined;
  const canSave =
    loaded && token.trim() !== '' && !checking && !keyMissing && !locked;
  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current || !canSave) return;
    busy.current = true;
    setChecking(true);
    setErrors({});
    setChecked(false);
    const sent = token;
    const outcome = await saveDefaultToken(block.host, sent.trim());
    busy.current = false;
    setChecking(false);
    settle(outcome, props, { sent, setToken, setChecked, setErrors, field });
  }
  return {
    field,
    token,
    checking,
    checked: checked !== undefined,
    warning: checked?.warning,
    errors,
    loaded,
    canSave,
    canRemove: block.entry?.tokenSet === true && !checking && !locked,
    removal,
    save,
    change: (value) => {
      setToken(value);
      setChecked(false);
    },
  };
}

export function useTyped(): {
  typed: boolean;
  onTyped: (host: DefaultTokenHost, typed: boolean) => void;
} {
  const [hosts, setHosts] = useState<ReadonlySet<DefaultTokenHost>>(new Set());
  const onTyped = useCallback((host: DefaultTokenHost, typed: boolean) => {
    setHosts((previous) => {
      if (previous.has(host) === typed) return previous;
      const next = new Set(previous);
      if (typed) next.add(host);
      else next.delete(host);
      return next;
    });
  }, []);
  return { typed: hosts.size > 0, onTyped };
}

export function useScrolledTo(): RefObject<HTMLDivElement | null> {
  const section = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);
  const scrollOnce = useCallback(() => {
    if (scrolled.current) return false;
    scrolled.current = true;
    return true;
  }, []);
  useHashScroll(section, scrollOnce, true, DEFAULT_TOKENS_ID);
  return section;
}
