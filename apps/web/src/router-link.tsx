import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** Routes that exist as designed coming-soon pages; their nav links get the pending treatment. */
const PENDING_ROUTES = new Set([
  '/protocolos',
  '/progresso',
  '/exames',
  '/pedidos',
  '/grupo',
  '/compartilhar',
  '/configuracoes',
]);

/**
 * Adapter so shared shells can render router links. Links to planned-but-unbuilt routes
 * stay clickable (they lead to a designed coming-soon page) but announce themselves as
 * pending through aria-disabled and consistent dimming in styles.css.
 */
export function RouterLink({ href, className, children, ...rest }: { href: string; className?: string; children: ReactNode; 'aria-current'?: 'page' }) {
  return (
    <Link
      to={href}
      className={className}
      {...(PENDING_ROUTES.has(href) ? { 'aria-disabled': 'true' as const } : {})}
      {...rest}
    >
      {children}
    </Link>
  );
}
