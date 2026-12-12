import { Link } from 'react-router';
import { Compass } from 'lucide-react';
import { EmptyState, buttonVariants } from '@x-nurse/ui';
import { useLanguage } from '../language';

/** Real not-found: the URL matches no backoffice route (typo or stale link). */
export function OutOfScope() {
  const { t } = useLanguage();
  return (
    <EmptyState
      icon={<Compass />}
      title={t('Página não encontrada', 'Page not found')}
      description={t('Este endereço não existe no backoffice. Confira a URL ou volte ao painel.', 'This address does not exist in the backoffice. Check the URL or go back to the dashboard.')}
      action={<Link to="/painel" className={buttonVariants({ variant: 'outline' })}>{t('Ir para o painel', 'Go to the dashboard')}</Link>}
    />
  );
}
