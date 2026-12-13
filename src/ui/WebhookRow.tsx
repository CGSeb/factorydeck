import type { ReactElement } from 'react';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { pillStyle } from './components/label-styles.ts';
import { useRowMotion } from './components/row-motion.ts';
import { formatAgo, formatDateTime } from './format.ts';
import type { Webhook } from './webhooks-api.ts';
import { type TestState, testMessage } from './webhooks-state.ts';
import {
  EDIT,
  OFF,
  REMOVE,
  SEND_TEST,
  SENDING,
  deliveryLine,
  eventsText,
  kindLabel,
  webhookRowKey,
} from './webhooks-view.ts';
import './notifications.css';

export interface WebhookRowProps {
  webhook: Webhook;
  now: Date;
  canTest: boolean;
  test: TestState | undefined;
  onTest: (webhook: Webhook) => void;
  canEdit: boolean;
  onEdit: (webhook: Webhook) => void;
  onRemove: (webhook: Webhook) => void;
}

const KIND_PILL = pillStyle('neutral');

function Delivery({
  webhook,
  now,
}: {
  webhook: Webhook;
  now: Date;
}): ReactElement {
  const line = deliveryLine(webhook);
  return (
    <p className="fd-webhook-delivery" data-tone={line.tone} aria-live="polite">
      {line.tone === 'muted' ? (
        line.text
      ) : (
        <>
          {line.before}{' '}
          <time dateTime={line.at} title={formatDateTime(line.at)}>
            {formatAgo(line.at, now)}
          </time>
          {line.after}
        </>
      )}
    </p>
  );
}

function TestResult({ test }: { test: TestState | undefined }): ReactElement {
  return (
    <span
      className="fd-webhook-test"
      data-tone={test?.state === 'failed' ? 'danger' : 'success'}
      aria-live="polite"
    >
      {testMessage(test)}
    </span>
  );
}

function RowButtons({
  webhook,
  canTest,
  test,
  onTest,
  canEdit,
  onEdit,
  onRemove,
}: Omit<WebhookRowProps, 'now'>): ReactElement {
  const sending = test?.state === 'sending';
  return (
    <div className="fd-webhook-buttons">
      <button
        type="button"
        className="fd-control fd-invitation-button"
        aria-label={`${SEND_TEST} ${webhook.name}`}
        disabled={!canTest || sending}
        onClick={() => {
          onTest(webhook);
        }}
      >
        <ButtonLabel
          label={SEND_TEST}
          waitingLabel={SENDING}
          waiting={sending}
        />
      </button>
      <button
        type="button"
        className="fd-control fd-invitation-button"
        aria-label={`${EDIT} ${webhook.name}`}
        data-webhook-edit={webhook.id}
        disabled={!canEdit}
        onClick={() => {
          onEdit(webhook);
        }}
      >
        {EDIT}
      </button>
      <button
        type="button"
        className="fd-control fd-invitation-button"
        aria-label={`${REMOVE} ${webhook.name}`}
        onClick={() => {
          onRemove(webhook);
        }}
      >
        {REMOVE}
      </button>
    </div>
  );
}

export function WebhookRow({ now, ...props }: WebhookRowProps): ReactElement {
  const { webhook } = props;
  const row = useRowMotion<HTMLLIElement>(webhookRowKey(webhook.id));
  return (
    <li ref={row} className="fd-webhook">
      <div className="fd-webhook-main">
        <strong className="fd-webhook-name">{webhook.name}</strong>
        <span style={KIND_PILL}>{kindLabel(webhook.kind)}</span>
        <code className="fd-webhook-url">{webhook.urlHint}</code>
        <span className="fd-webhook-events">{eventsText(webhook.events)}</span>
        {!webhook.enabled && <span className="fd-webhook-off">{OFF}</span>}
      </div>
      <Delivery webhook={webhook} now={now} />
      <div className="fd-webhook-actions">
        <RowButtons {...props} />
        <TestResult test={props.test} />
      </div>
    </li>
  );
}
