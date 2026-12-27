import type { ReactNode } from 'react';
import { Link } from 'react-router';

/**
 * Adapter so shared shells can render router links. Every nav route is a real screen since
 * 012; nothing announces itself as pending anymore.
 */
export function RouterLink({
  href, className, children, ...rest
}: {
  href: string;
  className?: string;
  children: ReactNode;
  'aria-current'?: 'page';
  'aria-label'?: string;
}) {
  return (
    <Link
      to={href}
      className={className}
      {...rest}
    >
      {children}
    </Link>
  );
}
