import { Link } from 'react-router';
import { Construction } from 'lucide-react';
import { EmptyState, buttonVariants } from '@x-nurse/ui';

export function OutOfScope() {
  return (
    <EmptyState
      icon={<Construction />}
      title="Fora da POC de layout"
      description="Esta tela entra na implementação oficial. A POC mostra Hoje, Agenda e Estoque."
      action={<Link to="/hoje" className={buttonVariants({ variant: 'outline' })}>Ir para Hoje</Link>}
    />
  );
}
