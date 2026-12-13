import { type RefObject, useContext, useEffect, useRef, useState } from 'react';
import { useMotionTimer } from './components/motion-timer.ts';
import { RowMotionContext } from './components/row-motion.ts';
import { noLongerThere } from './projects-view.ts';
import { useRefreshingState } from './skills-api.ts';
import type {
  LoadWebhooks,
  RemoveWebhook,
  TestOutcome,
  TestWebhook,
  Webhook,
  WebhookList,
  WebhooksLoad,
} from './webhooks-api.ts';
import {
  SENT,
  SENT_MS,
  WEBHOOK_REMOVED,
  webhookRowKey,
} from './webhooks-view.ts';

type Response = WebhooksLoad & { refreshSeconds: number };

export interface WebhookListState {
  list: WebhookList | undefined;
  webhooks: readonly Webhook[];
  failure: string | undefined;
  readAgain: () => void;
  drop: (id: number) => void;
}

export function useWebhookList(
  project: { id: number; name: string },
  loadWebhooks: LoadWebhooks,
  refreshSeconds: number,
): WebhookListState {
  const { id, name } = project;
  const [reads, setReads] = useState(0);
  const [held, setHeld] = useState<WebhookList>();
  const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
  const { response } = useRefreshingState<Response>(
    `webhooks-${String(id)}-${String(refreshSeconds)}`,
    async () => ({ ...(await loadWebhooks(id)), refreshSeconds }),
    String(id),
    { counter: reads },
  );
  useEffect(() => {
    if (response?.status === 'ok') setHeld(response);
  }, [response]);
  const list = response?.status === 'ok' ? response : held;
  let failure: string | undefined;
  if (response?.status === 'missing') failure = noLongerThere(name);
  if (response?.status === 'failed') failure = response.message;
  return {
    list,
    webhooks: (list?.webhooks ?? []).filter(
      (webhook) => !removed.has(webhook.id),
    ),
    failure,
    readAgain: () => {
      setReads((count) => count + 1);
    },
    drop: (webhookId) => {
      setRemoved((last) => new Set([...last, webhookId]));
    },
  };
}

export type TestState =
  | { state: 'sending'; seq: number }
  | { state: 'sent'; seq: number }
  | { state: 'failed'; seq: number; message: string };

export function testMessage(test: TestState | undefined): string {
  if (test === undefined || test.state === 'sending') return '';
  return test.state === 'sent' ? SENT : test.message;
}

function resultOf(outcome: TestOutcome, seq: number): TestState {
  switch (outcome.status) {
    case 'sent':
      return { state: 'sent', seq };
    case 'refused':
      return { state: 'failed', seq, message: `Failed: ${outcome.error}` };
    case 'missing':
      return { state: 'failed', seq, message: WEBHOOK_REMOVED };
    case 'failed':
      return { state: 'failed', seq, message: outcome.message };
  }
}

type Tests = Readonly<Record<number, TestState>>;

function withTest(
  tests: Tests,
  id: number,
  test: TestState | undefined,
): Tests {
  const { [id]: _, ...rest } = tests;
  return test === undefined ? rest : { ...rest, [id]: test };
}

function useSentClear(
  setTests: (change: (tests: Tests) => Tests) => void,
): (id: number, seq: number) => void {
  const timer = useMotionTimer();
  const cancels = useRef(new Set<() => void>());
  useEffect(() => {
    const all = cancels.current;
    return () => {
      for (const cancel of all) cancel();
    };
  }, []);
  return (id, seq) => {
    const cancel = timer(SENT_MS, () => {
      cancels.current.delete(cancel);
      setTests((tests) =>
        tests[id]?.seq === seq ? withTest(tests, id, undefined) : tests,
      );
    });
    cancels.current.add(cancel);
  };
}

export function useWebhookTests(
  projectId: number,
  testWebhook: TestWebhook,
  listState: Pick<WebhookListState, 'webhooks' | 'readAgain'>,
): { tests: Tests; send: (id: number) => Promise<void> } {
  const [tests, setTests] = useState<Tests>({});
  const seqs = useRef(0);
  const shown = useRef(listState.webhooks);
  shown.current = listState.webhooks;
  const clearLater = useSentClear(setTests);
  async function send(id: number): Promise<void> {
    seqs.current += 1;
    const seq = seqs.current;
    setTests((last) => withTest(last, id, { state: 'sending', seq }));
    const outcome = await testWebhook(projectId, id);
    const gone = !shown.current.some((webhook) => webhook.id === id);
    const result = gone ? undefined : resultOf(outcome, seq);
    setTests((last) =>
      last[id]?.seq === seq ? withTest(last, id, result) : last,
    );
    if (result?.state === 'sent') clearLater(id, seq);
    if (!gone && outcome.status !== 'missing') listState.readAgain();
  }
  return { tests, send };
}

export interface WebhookRemovalState {
  removal: WebhookRemoval | undefined;
  open: (webhook: Webhook) => void;
  close: () => void;
  confirm: (webhook: Webhook) => Promise<void>;
}

export interface WebhookRemoval {
  webhook: Webhook;
  state: 'idle' | 'removing' | 'failed';
  message?: string | undefined;
}

function useFocusTitle(
  title: RefObject<HTMLHeadingElement | null>,
): () => void {
  const [checks, setChecks] = useState(0);
  useEffect(() => {
    if (checks === 0) return;
    const active = document.activeElement;
    if (active === null || active === document.body) title.current?.focus();
  }, [checks, title]);
  return () => {
    setChecks((count) => count + 1);
  };
}

export function useWebhookRemoval(
  projectId: number,
  removeWebhook: RemoveWebhook,
  {
    drop,
    title,
  }: {
    drop: (id: number) => void;
    title: RefObject<HTMLHeadingElement | null>;
  },
): WebhookRemovalState {
  const [removal, setRemoval] = useState<WebhookRemoval>();
  const inFlight = useRef(new Set<number>());
  const motion = useContext(RowMotionContext);
  const focusTitle = useFocusTitle(title);
  function update(id: number, next: WebhookRemoval | undefined): void {
    setRemoval((current) => (current?.webhook.id === id ? next : current));
  }
  async function confirm(webhook: Webhook): Promise<void> {
    const { id } = webhook;
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setRemoval({ webhook, state: 'removing' });
    const outcome = await removeWebhook(projectId, id);
    inFlight.current.delete(id);
    if (outcome.status === 'failed') {
      update(id, { webhook, state: 'failed', message: outcome.message });
      return;
    }
    motion?.leave(webhookRowKey(id));
    update(id, undefined);
    drop(id);
    focusTitle();
  }
  return {
    removal,
    open: (webhook) => {
      setRemoval({
        webhook,
        state: inFlight.current.has(webhook.id) ? 'removing' : 'idle',
      });
    },
    close: () => {
      setRemoval(undefined);
    },
    confirm,
  };
}
