import { useContext, useEffect, useRef, useState } from 'react';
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
  SAVED_WEBHOOK,
  SAVED_WEBHOOK_MS,
  SENT,
  SENT_MS,
  WEBHOOK_REMOVED,
  webhookRowKey,
} from './webhooks-view.ts';

type Generation = { generation: number };

type Response = WebhooksLoad & { refreshSeconds: number } & Generation;

type Read = WebhookList & Generation;

interface SavedWebhook extends Generation {
  webhook: Webhook;
}

export interface WebhookListState {
  list: WebhookList | undefined;
  webhooks: readonly Webhook[];
  failure: string | undefined;
  readAgain: () => void;
  drop: (id: number) => void;
  put: (webhook: Webhook) => void;
}

export function shownWebhooks(
  read: Read | undefined,
  saved: readonly SavedWebhook[],
  removed: ReadonlySet<number>,
): Webhook[] {
  const readAt = read?.generation ?? 0;
  const newer = saved.filter(({ generation }) => generation > readAt);
  const savedOf = (id: number): Webhook | undefined =>
    newer.findLast(({ webhook }) => webhook.id === id)?.webhook;
  const listed = (read?.webhooks ?? []).map(
    (webhook) => savedOf(webhook.id) ?? webhook,
  );
  const added = newer
    .map(({ webhook }) => webhook)
    .filter(
      (webhook, index, all) =>
        !listed.some(({ id }) => id === webhook.id) &&
        all.findLastIndex(({ id }) => id === webhook.id) === index,
    );
  return [...listed, ...added].filter((webhook) => !removed.has(webhook.id));
}

export function useWebhookList(
  project: { id: number; name: string },
  loadWebhooks: LoadWebhooks,
  refreshSeconds: number,
): WebhookListState {
  const { id, name } = project;
  const [reads, setReads] = useState(0);
  const [held, setHeld] = useState<Read>();
  const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
  const [saved, setSaved] = useState<readonly SavedWebhook[]>([]);
  const generation = useRef(0);
  const { response } = useRefreshingState<Response>(
    `webhooks-${String(id)}-${String(refreshSeconds)}`,
    async () => {
      const started = generation.current;
      return {
        ...(await loadWebhooks(id)),
        refreshSeconds,
        generation: started,
      };
    },
    String(id),
    { counter: reads },
  );
  useEffect(() => {
    if (response?.status !== 'ok') return;
    setHeld(response);
    setSaved((last) =>
      last.some(({ generation }) => generation <= response.generation)
        ? last.filter(({ generation }) => generation > response.generation)
        : last,
    );
  }, [response]);
  const read = response?.status === 'ok' ? response : held;
  let failure: string | undefined;
  if (response?.status === 'missing') failure = noLongerThere(name);
  if (response?.status === 'failed') failure = response.message;
  return {
    list: read,
    webhooks: shownWebhooks(read, saved, removed),
    failure,
    readAgain: () => {
      setReads((count) => count + 1);
    },
    drop: (webhookId) => {
      setRemoved((last) => new Set([...last, webhookId]));
    },
    put: (webhook) => {
      generation.current += 1;
      const entry = { webhook, generation: generation.current };
      setSaved((last) => [...last, entry]);
    },
  };
}

export type TestState =
  | { state: 'sending'; seq: number }
  | { state: 'sent'; seq: number }
  | { state: 'saved'; seq: number }
  | { state: 'failed'; seq: number; message: string };

export function testMessage(test: TestState | undefined): string {
  if (test === undefined || test.state === 'sending') return '';
  if (test.state === 'sent') return SENT;
  return test.state === 'saved' ? SAVED_WEBHOOK : test.message;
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
): (id: number, seq: number, ms: number) => void {
  const timer = useMotionTimer();
  const cancels = useRef(new Set<() => void>());
  useEffect(() => {
    const all = cancels.current;
    return () => {
      for (const cancel of all) cancel();
    };
  }, []);
  return (id, seq, ms) => {
    const cancel = timer(ms, () => {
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
): {
  tests: Tests;
  send: (id: number) => Promise<void>;
  markSaved: (id: number, urlChanged: boolean) => void;
} {
  const [tests, setTests] = useState<Tests>({});
  const seqs = useRef(0);
  const latestSends = useRef(new Map<number, number>());
  const urlEdits = useRef(new Map<number, number>());
  const shown = useRef(listState.webhooks);
  shown.current = listState.webhooks;
  const clearLater = useSentClear(setTests);
  function nextSeq(): number {
    seqs.current += 1;
    return seqs.current;
  }
  async function send(id: number): Promise<void> {
    const seq = nextSeq();
    latestSends.current.set(id, seq);
    const urlEditsBefore = urlEdits.current.get(id);
    setTests((last) => withTest(last, id, { state: 'sending', seq }));
    const outcome = await testWebhook(projectId, id);
    const gone = !shown.current.some((webhook) => webhook.id === id);
    const result = gone ? undefined : resultOf(outcome, seq);
    const current =
      latestSends.current.get(id) === seq &&
      urlEdits.current.get(id) === urlEditsBefore;
    if (current) setTests((last) => withTest(last, id, result));
    if (current && result?.state === 'sent') clearLater(id, seq, SENT_MS);
    if (!gone && outcome.status !== 'missing') listState.readAgain();
  }
  return {
    tests,
    send,
    markSaved: (id, urlChanged) => {
      if (urlChanged) urlEdits.current.set(id, nextSeq());
      const seq = nextSeq();
      setTests((last) => withTest(last, id, { state: 'saved', seq }));
      clearLater(id, seq, SAVED_WEBHOOK_MS);
    },
  };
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

export function useWebhookRemoval(
  projectId: number,
  removeWebhook: RemoveWebhook,
  {
    drop,
    focusLost,
  }: {
    drop: (id: number) => void;
    focusLost: () => void;
  },
): WebhookRemovalState {
  const [removal, setRemoval] = useState<WebhookRemoval>();
  const inFlight = useRef(new Set<number>());
  const motion = useContext(RowMotionContext);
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
    focusLost();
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
