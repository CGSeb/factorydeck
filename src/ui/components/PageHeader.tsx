import type { ReactElement, ReactNode, Ref } from 'react';
import { type RenderLink, renderAnchor } from './link.ts';
import './layout.css';

export interface PageHeaderBack {
  label: string;
  href: string;
}

export interface PageHeaderProps {
  title: ReactNode;
  back?: PageHeaderBack;
  summary?: ReactNode;
  slot?: ReactNode;
  /** Filter rows kept in view with the title and the slot while the page scrolls. */
  controls?: ReactNode;
  variant?: 'plain' | 'headline';
  /** Keeps the summary line's height while the summary is still loading. */
  pending?: boolean;
  reloading?: boolean;
  renderLink?: RenderLink;
  titleRef?: Ref<HTMLHeadingElement> | undefined;
  children?: ReactNode;
}

function Summary({
  summary,
  pending,
}: {
  summary: ReactNode;
  pending: boolean;
}): ReactNode {
  if (summary !== undefined) {
    return <p className="fd-page-summary">{summary}</p>;
  }
  return pending ? (
    <p className="fd-page-summary" aria-hidden="true">
      {' '}
    </p>
  ) : null;
}

export function PageHeader({
  title,
  back,
  summary,
  slot,
  controls,
  variant = 'plain',
  pending = false,
  reloading = false,
  renderLink = renderAnchor,
  titleRef,
  children,
}: PageHeaderProps): ReactElement {
  const sticky =
    children === undefined && (slot !== undefined || controls !== undefined);
  return (
    <div
      className="fd-page-header"
      data-variant={variant}
      data-sticky={sticky}
      data-reloading={reloading}
    >
      {back !== undefined &&
        renderLink({
          href: back.href,
          className: 'fd-back',
          children: `← ${back.label}`,
        })}
      <div className="fd-page-header-row">
        <div className="fd-page-header-text">
          <h1
            ref={titleRef}
            className="fd-page-title"
            tabIndex={titleRef === undefined ? undefined : -1}
          >
            {title}
          </h1>
          <Summary summary={summary} pending={pending} />
        </div>
        {slot !== undefined && (
          <div className="fd-page-header-slot">{slot}</div>
        )}
      </div>
      {controls !== undefined && (
        <div className="fd-page-header-controls">{controls}</div>
      )}
      {children}
      {reloading && (
        <span className="fd-reload-line" aria-hidden="true">
          <span className="fd-reload-line-bar" />
        </span>
      )}
    </div>
  );
}
