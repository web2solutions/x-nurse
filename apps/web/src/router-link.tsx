import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** Adapter so shared shells can render router links. */
export function RouterLink({
  href, className, children, ...rest
}: { href: string; className?: string; children: ReactNode; 'aria-current'?: 'page' }) {
  return (
    <Link to={href} className={className} {...rest}>
      {children}
    </Link>
  );
}
