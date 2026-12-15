import { type ReactElement, type RefObject, useContext, useRef } from 'react';
import { MAX_WEBHOOKS } from '../notifications/types.ts';
import { Answer } from './components/Answer.tsx';
import { Panel } from './components/Panel.tsx';
import {
  RowMotionContext,
  useLeavingHold,
  useRowMotionStore,
} from './components/row-motion.ts';
import { StatusLine } from './components/StatusLine.tsx';
import { useReportChanged } from './leave-guard.ts';
import { RemoveDialog } from './components/RemoveDialog.tsx';
import { type WebhookFormState, useWebhookForm } from './use-webhook-form.ts';
import { useNow } from './use-now.ts';
import { useWebhookFocus } from './webhook-focus.ts';
import { WebhookForm } from './WebhookForm.tsx';
import {
  type MaybeWebhookSources,
  type Webhook,
  type WebhookSources,
  webhookSourcesOf,
} from './webhooks-api.ts';
import {
  type WebhookListState,
  useWebhookList,
  useWebhookRemoval,
  useWebhookTests,
} from './webhooks-state.ts';
import {
  ADD_WEBHOOK,
  AT_MOST_TEN,
  NOTIFICATIONS,
  NOTIFICATIONS_TEXT,
  NO_LINKS,
  NO_SECRET_KEY,
  NO_WEBHOOK,
  REMOVE_WEBHOOK_TEXT,
  webhookRowKey,
} from './webhooks-view.ts';
import { WebhookRow } from './WebhookRow.tsx';
import './invitations.css';
import './notifications.css';
import './setup-page.css';

const LOADING = 'Loading…';

export interface NotificationsSectionProps extends WebhookSources {
  project: { id: number; name: string };
  refreshSeconds: number;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onChanged?: ((changed: boolean) => void) | undefined;
  now?: Date | undefined;
}

function Warnings({ state }: { state: WebhookListState }): ReactElement {
  const { list, failure } = state;
  return (
    <>
      {list?.links === false && (
        <p className="fd-notifications-warning">{NO_LINKS}</p>
      )}
      {list?.secretKey === false && (
        <p className="fd-notifications-warning">{NO_SECRET_KEY}</p>
      )}
      {failure !== undefined && (
        <Answer className="fd-notifications-failure" text={failure} />
      )}
      {list === undefined && failure === undefined && (
        <StatusLine>{LOADING}</StatusLine>
      )}
    </>
  );
}

function AddWebhook({
  webhooks,
  secretKey,
  form,
}: {
  webhooks: readonly Webhook[];
  secretKey: boolean;
  form: WebhookFormState;
}): ReactElement | undefined {
  if (form.target?.mode === 'add') return <WebhookForm key="add" form={form} />;
  if (form.target !== undefined) return undefined;
  const full = webhooks.length >= MAX_WEBHOOKS;
  return (
    <div className="fd-webhook-add">
      <button
        type="button"
        className="fd-control fd-dialog-button"
        data-webhook-add=""
        disabled={full || !secretKey}
        onClick={() => {
          form.open({ mode: 'add' });
        }}
      >
        {ADD_WEBHOOK}
      </button>
      {full && <span className="fd-webhook-add-limit">{AT_MOST_TEN}</span>}
    </div>
  );
}

function editedRow(form: WebhookFormState): ReactElement | undefined {
  const { target } = form;
  if (target?.mode !== 'edit') return undefined;
  return (
    <li key={`edit-${String(target.webhook.id)}`} className="fd-webhook-edit">
      <WebhookForm form={form} />
    </li>
  );
}

function useSection(props: NotificationsSectionProps) {
  const { project, loadWebhooks, testWebhook, removeWebhook } = props;
  const root = useRef<HTMLDivElement>(null);
  const motion = useContext(RowMotionContext);
  const state = useWebhookList(project, loadWebhooks, props.refreshSeconds);
  const { tests, send, markSaved } = useWebhookTests(
    project.id,
    testWebhook,
    state,
  );
  const focus = useWebhookFocus(root, props.titleRef);
  const removal = useWebhookRemoval(project.id, removeWebhook, {
    drop: state.drop,
    focusLost: () => {
      focus('add', true);
    },
  });
  const form = useWebhookForm({
    project,
    addWebhook: props.addWebhook,
    editWebhook: props.editWebhook,
    webhooks: state.webhooks,
    urlEnabled: state.list?.secretKey ?? true,
    readAgain: state.readAgain,
    onSaved: (webhook, added, urlChanged) => {
      if (added) motion?.arrive(webhookRowKey(webhook.id));
      state.put(webhook);
      markSaved(webhook.id, urlChanged);
      focus({ edit: webhook.id });
    },
    onClosed: focus,
  });
  useReportChanged(form.changed, props.onChanged);
  return { root, state, tests, send, removal, form };
}

type Section = ReturnType<typeof useSection>;

function listRows(
  { state, tests, send, removal, form }: Section,
  now: Date,
): (ReactElement | undefined)[] {
  const { list, webhooks } = state;
  const { target } = form;
  const editing = target?.mode === 'edit' ? target.webhook.id : undefined;
  const rows = webhooks.map((webhook, index) =>
    webhook.id === editing ? (
      editedRow(form)
    ) : (
      <WebhookRow
        key={webhook.id}
        webhook={webhook}
        now={now}
        canTest={list?.secretKey ?? false}
        test={tests[webhook.id]}
        onTest={(shown) => void send(shown.id)}
        canEdit={target === undefined}
        onEdit={(shown) => {
          form.open({ mode: 'edit', webhook: shown, index });
        }}
        onRemove={removal.open}
      />
    ),
  );
  if (form.removed && target?.mode === 'edit') {
    rows.splice(Math.min(target.index, rows.length), 0, editedRow(form));
  }
  return rows;
}

function Removal({
  removal,
}: {
  removal: Section['removal'];
}): ReactElement | undefined {
  const current = removal.removal;
  if (current === undefined) return undefined;
  return (
    <RemoveDialog
      title={`Remove ${current.webhook.name}?`}
      text={REMOVE_WEBHOOK_TEXT}
      removing={current.state === 'removing'}
      message={current.message}
      onCancel={removal.close}
      onConfirm={() => void removal.confirm(current.webhook)}
    />
  );
}

function SectionBody(props: NotificationsSectionProps): ReactElement {
  const section = useSection(props);
  const { root, state, form } = section;
  const rows = listRows(section, useNow(props.now));
  const { list, webhooks } = state;
  const holding = useLeavingHold(webhooks.map(({ id }) => webhookRowKey(id)));
  const loaded = list !== undefined;
  return (
    <div ref={root} className="fd-notifications">
      <p className="fd-notifications-text">{NOTIFICATIONS_TEXT}</p>
      <Warnings state={state} />
      {loaded && rows.length === 0 && !holding && (
        <p className="fd-notifications-empty">{NO_WEBHOOK}</p>
      )}
      {loaded && (rows.length > 0 || holding) && (
        <ul className="fd-webhooks" aria-label="Webhooks">
          {rows}
        </ul>
      )}
      {loaded && (
        <AddWebhook
          webhooks={webhooks}
          secretKey={list.secretKey}
          form={form}
        />
      )}
      <Removal removal={section.removal} />
    </div>
  );
}

export function NotificationsSection(
  props: NotificationsSectionProps,
): ReactElement {
  return (
    <Panel heading={NOTIFICATIONS}>
      <RowMotionContext value={useRowMotionStore()}>
        <SectionBody {...props} />
      </RowMotionContext>
    </Panel>
  );
}

export function NotificationsSlot({
  sources,
  ...props
}: Omit<NotificationsSectionProps, keyof WebhookSources> & {
  sources: MaybeWebhookSources;
}): ReactElement | undefined {
  const webhooks = webhookSourcesOf(sources);
  if (webhooks === undefined) return undefined;
  return <NotificationsSection {...props} {...webhooks} />;
}
