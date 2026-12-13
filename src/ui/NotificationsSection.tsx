import type { ReactElement, RefObject } from 'react';
import { Answer } from './components/Answer.tsx';
import { Panel } from './components/Panel.tsx';
import {
  RowMotionContext,
  useLeavingHold,
  useRowMotionStore,
} from './components/row-motion.ts';
import { StatusLine } from './components/StatusLine.tsx';
import { RemoveWebhookDialog } from './RemoveWebhookDialog.tsx';
import { useNow } from './use-now.ts';
import type { WebhookSources } from './webhooks-api.ts';
import {
  type WebhookListState,
  useWebhookList,
  useWebhookRemoval,
  useWebhookTests,
} from './webhooks-state.ts';
import {
  NOTIFICATIONS,
  NOTIFICATIONS_TEXT,
  NO_LINKS,
  NO_SECRET_KEY,
  NO_WEBHOOK,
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

function SectionBody(props: NotificationsSectionProps): ReactElement {
  const { project, loadWebhooks, testWebhook, removeWebhook } = props;
  const state = useWebhookList(project, loadWebhooks, props.refreshSeconds);
  const { tests, send } = useWebhookTests(project.id, testWebhook, state);
  const removal = useWebhookRemoval(project.id, removeWebhook, {
    drop: state.drop,
    title: props.titleRef,
  });
  const now = useNow(props.now);
  const { list, webhooks } = state;
  const holding = useLeavingHold(webhooks.map(({ id }) => webhookRowKey(id)));
  const current = removal.removal;
  return (
    <div className="fd-notifications">
      <p className="fd-notifications-text">{NOTIFICATIONS_TEXT}</p>
      <Warnings state={state} />
      {list !== undefined && webhooks.length === 0 && !holding && (
        <p className="fd-notifications-empty">{NO_WEBHOOK}</p>
      )}
      {list !== undefined && (webhooks.length > 0 || holding) && (
        <ul className="fd-webhooks" aria-label="Webhooks">
          {webhooks.map((webhook) => (
            <WebhookRow
              key={webhook.id}
              webhook={webhook}
              now={now}
              canTest={list.secretKey}
              test={tests[webhook.id]}
              onTest={(shown) => void send(shown.id)}
              onRemove={removal.open}
            />
          ))}
        </ul>
      )}
      {current !== undefined && (
        <RemoveWebhookDialog
          name={current.webhook.name}
          removing={current.state === 'removing'}
          message={current.message}
          onCancel={removal.close}
          onConfirm={() => void removal.confirm(current.webhook)}
        />
      )}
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
