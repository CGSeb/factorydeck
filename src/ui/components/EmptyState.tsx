import type { ReactElement, ReactNode } from 'react';
import './layout.css';

export interface EmptyStateStep {
  key: string;
  content: ReactNode;
}

export interface EmptyStateProps {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
  reserve?: 'heading' | 'subtitle' | undefined;
  steps?: readonly EmptyStateStep[];
  note?: ReactNode;
  footnote?: ReactNode;
}

function Heading({
  title,
  subtitle,
  text,
  action,
  reserve,
}: Pick<
  EmptyStateProps,
  'title' | 'subtitle' | 'text' | 'action' | 'reserve'
>): ReactElement {
  const reserved = reserve === 'heading';
  return (
    <div
      className={reserved ? 'fd-empty-reserved' : undefined}
      aria-hidden={reserved || undefined}
    >
      <h1 className="fd-empty-title">{title}</h1>
      {subtitle !== undefined && (
        <p
          className={`fd-empty-subtitle${reserve === 'subtitle' ? ' fd-empty-reserved' : ''}`}
          aria-hidden={reserve === 'subtitle' || undefined}
        >
          {subtitle}
        </p>
      )}
      {text !== undefined && <p className="fd-empty-text">{text}</p>}
      {action !== undefined && <p className="fd-empty-action">{action}</p>}
    </div>
  );
}

export function EmptyState({
  eyebrow,
  steps,
  note,
  footnote,
  ...heading
}: EmptyStateProps): ReactElement {
  return (
    <div className="fd-empty">
      {eyebrow !== undefined && <p className="fd-empty-eyebrow">{eyebrow}</p>}
      <Heading {...heading} />
      {steps !== undefined && steps.length > 0 && (
        <ol className="fd-empty-steps">
          {steps.map((step) => (
            <li key={step.key}>
              <div>{step.content}</div>
            </li>
          ))}
        </ol>
      )}
      {note !== undefined && <p className="fd-empty-note">{note}</p>}
      {footnote !== undefined && (
        <p className="fd-empty-footnote">{footnote}</p>
      )}
    </div>
  );
}
