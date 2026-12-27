import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { Badge, buttonVariants } from '@x-nurse/ui';
import { ComingSoonArt, NotFoundArt } from '../art';
import { say } from '../say';

/**
 * Designed placeholders (009/FR-003, FR-008): a "coming soon" page for routes that are
 * planned but not built yet, and a real 404 for URLs that do not exist. The two are
 * deliberately distinct so nobody confuses "not built" with "does not exist".
 */
export function ComingSoon({ title, description }: { title: string; description: string }) {
  return (
    <div data-testid="coming-soon" className="mx-auto flex max-w-lg flex-col items-center px-4 py-10 text-center">
      <ComingSoonArt className="max-w-xs" />
      <Badge variant="warning" className="mt-6">{say('Em breve')}</Badge>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">{description}</p>
      <Link to="/hoje" className={buttonVariants({ variant: 'outline', className: 'mt-6' })}>
        <ArrowLeft /> {say('Voltar para Hoje')}
      </Link>
    </div>
  );
}

export function NotFound() {
  return (
    <div data-testid="not-found" className="mx-auto flex max-w-lg flex-col items-center px-4 py-10 text-center">
      <NotFoundArt className="max-w-xs" />
      <p className="mt-6 font-mono text-xs uppercase tracking-widest text-subtle">{say('Erro 404')}</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{say('Página não encontrada')}</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">
        {say('Este endereço não existe no x-nurse. Confira o link ou volte para a sua página inicial.')}
      </p>
      <Link to="/hoje" className={buttonVariants({ variant: 'outline', className: 'mt-6' })}>
        <ArrowLeft /> {say('Ir para Hoje')}
      </Link>
    </div>
  );
}
