import type { ReactElement, ReactNode } from 'react';

export interface AnswerProps {
  text: string | undefined;
  className: string;
  role?: 'alert' | 'status';
  id?: string | undefined;
  as?: 'p' | 'span';
  children?: ReactNode;
}

export function Answer({
  text,
  className,
  role = 'alert',
  id,
  as: Tag = 'p',
  children,
}: AnswerProps): ReactElement {
  const content = children ?? text;
  return (
    <Tag id={id} className={className} role={role}>
      {content === undefined || content === null || content === '' ? null : (
        <span key={text} className="fd-answer">
          {content}
        </span>
      )}
    </Tag>
  );
}
