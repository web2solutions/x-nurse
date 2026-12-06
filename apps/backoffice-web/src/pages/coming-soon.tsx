import { Link, useLocation } from 'react-router';
import { Hammer } from 'lucide-react';
import { buttonVariants } from '@x-nurse/ui';

const areas: Record<string, string> = {
  '/feedback': 'Feedback',
  '/afiliados': 'Afiliados e pagamentos',
  '/categorias': 'Categorias',
  '/guia': 'Guia e glossário',
  '/noticias': 'Notícias',
  '/termos': 'Termos legais',
  '/jobs': 'Jobs',
  '/cambio': 'Câmbio',
  '/operadores': 'Operadores',
};

/** Planned area not yet delivered: honest "coming soon", distinct from the not-found catch-all. */
export function ComingSoon() {
  const { pathname } = useLocation();
  const area = areas[pathname] ?? 'Esta área';
  return (
    <div className="relative mx-auto flex max-w-2xl flex-col items-center overflow-hidden rounded-xl border border-border bg-card px-6 py-16 text-center" data-testid="coming-soon">
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" aria-hidden />
      <span className="relative mb-4 rounded-full bg-primary/10 p-3 text-primary"><Hammer className="size-6" aria-hidden /></span>
      <h1 className="relative text-xl font-semibold tracking-tight">{area} chega em breve</h1>
      <p className="relative mt-2 max-w-md text-sm text-muted">
        Esta área do backoffice está planejada e ainda não foi entregue. O item do menu fica marcado
        como <span className="rounded-full border border-input px-1.5 text-[10px] font-semibold uppercase tracking-wide text-subtle">em breve</span> até
        a funcionalidade existir de verdade.
      </p>
      <Link to="/painel" className={buttonVariants({ variant: 'outline', className: 'relative mt-6' })}>Voltar ao painel</Link>
    </div>
  );
}
