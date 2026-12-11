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
  return (
    <Tag key={text} id={id} className={`${className} fd-answer`} role={role}>
      {children ?? text}
    </Tag>
  );
}
