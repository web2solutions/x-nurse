import Link from 'next/link';
import { Disclaimer, Logo } from '@x-nurse/ui';

const cols = [
  { title: 'Catálogo', links: [['Peptídeos', '/peptideos'], ['Suplementos', '/suplementos'], ['Comparar', '/comparar'], ['Categorias', '/peptideos']] },
  { title: 'Aprender', links: [['Guia', '/guia'], ['Glossário', '/glossario'], ['Calculadoras', '/calculadoras'], ['Notícias', '/noticias']] },
  { title: 'x-nurse', links: [['Sobre', '/sobre'], ['Afiliados', '/afiliados'], ['Termos', '/termos'], ['Privacidade', '/privacidade']] },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-border bg-surface">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 lg:grid-cols-[1.4fr_repeat(3,1fr)] lg:px-8">
        <div className="space-y-4">
          <Logo />
          <p className="max-w-xs text-sm text-muted">Estoque, reconstituição, protocolos e doses em um só lugar, para você e seu grupo. Gratuito.</p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-subtle">{c.title}</h2>
            <ul className="space-y-2 text-sm">
              {c.links.map(([label, href]) => <li key={label}><Link href={href ?? '/'} className="text-muted hover:text-foreground">{label}</Link></li>)}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto max-w-7xl px-4 pb-10 lg:px-8">
        <Disclaimer />
        <p className="mt-6 text-xs text-subtle">© 2026 x-nurse · POC de layout com dados de exemplo</p>
      </div>
    </footer>
  );
}
