import { type ReactElement, type ReactNode, type Ref, useId } from 'react';
import { type RenderLink, renderAnchor } from './link.ts';
import './layout.css';

export interface PanelLink {
  label: string;
  href: string;
}

export interface PanelProps {
  heading?: ReactNode;
  link?: PanelLink;
  children: ReactNode;
  renderLink?: RenderLink;
  headingRef?: Ref<HTMLHeadingElement>;
}

export function Panel({
  heading,
  link,
  children,
  renderLink = renderAnchor,
  headingRef,
}: PanelProps): ReactElement {
  const headingId = useId();
  const hasHead = heading !== undefined || link !== undefined;
  return (
    <section
      className="fd-panel"
      aria-labelledby={heading === undefined ? undefined : headingId}
    >
      {hasHead && (
        <div className="fd-panel-head">
          {heading !== undefined && (
            <h2
              ref={headingRef}
              id={headingId}
              className="fd-panel-heading"
              {...(headingRef === undefined ? {} : { tabIndex: -1 })}
            >
              {heading}
            </h2>
          )}
          {link !== undefined &&
            renderLink({
              href: link.href,
              className: 'fd-panel-link',
              children: link.label,
            })}
        </div>
      )}
      {children}
    </section>
  );
}
