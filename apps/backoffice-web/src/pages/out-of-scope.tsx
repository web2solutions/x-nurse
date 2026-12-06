import { Link } from 'react-router';
import { Compass } from 'lucide-react';
import { EmptyState, buttonVariants } from '@x-nurse/ui';

/** Real not-found: the URL matches no backoffice route (typo or stale link). */
export function OutOfScope() {
  return (
    <EmptyState
      icon={<Compass />}
      title="Página não encontrada"
      description="Este endereço não existe no backoffice. Confira a URL ou volte ao painel."
      action={<Link to="/painel" className={buttonVariants({ variant: 'outline' })}>Ir para o painel</Link>}
    />
  );
}
