import { siteSay } from '../lib/site-say';
import { requestLocale } from '../lib/site-request-locale';
/** Public FAQ (trust layer). Answers repeat only what the site already states elsewhere. */
const items = [
  {
    q: 'Quanto custa?',
    a: 'É grátis. Os catálogos e as calculadoras abrem direto no navegador, e a conta no app é gratuita e sem cartão.',
  },
  {
    q: 'O que encontro em uma ficha?',
    a: 'O que está publicado sobre o composto: classe, mecanismo, via, meia-vida e, nos peptídeos, sequência e estrutura 3D. Uma faixa descrita não é uma dose para você.',
  },
  {
    q: 'Onde ficam os números que digito nas calculadoras?',
    a: 'No seu aparelho. As contas acontecem no seu navegador.',
  },
  {
    q: 'Quem vê meus dados de saúde no app?',
    a: 'O seu grupo. Peso, exames e fotos ficam cifrados, e a equipe do X-Coach só abre com um motivo registrado.',
  },
  {
    q: 'O X-Coach é uma loja?',
    a: 'É um catálogo de consulta e um app de rotina. Você pesquisa aqui e organiza o seu dia no app.',
  },
];

export async function Faq() {
  const locale = await requestLocale();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({
      '@type': 'Question',
      name: siteSay(locale, i.q),
      acceptedAnswer: { '@type': 'Answer', text: siteSay(locale, i.a) },
    })),
  };
  return (
    <section aria-labelledby="faq-titulo" className="mx-auto mt-20 max-w-7xl px-4 lg:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</gu, '\\u003c') }} />
      <div className="max-w-2xl">
        <p className="public-kicker">{siteSay(locale, 'Perguntas frequentes')}</p>
        <h2 id="faq-titulo" className="public-display mt-1 text-2xl font-semibold tracking-tight">{siteSay(locale, 'Antes de começar')}</h2>
      </div>
      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        {items.map((i) => (
          <details key={i.q} className="public-surface-hover group rounded-xl border border-border bg-card p-4 open:border-primary/30">
            <summary className="cursor-pointer list-none text-sm font-medium marker:hidden [&::-webkit-details-marker]:hidden">
              <span className="flex min-w-0 items-center justify-between gap-3">
                <span className="min-w-0">{siteSay(locale, i.q)}</span>
                <span aria-hidden className="text-primary transition-transform group-open:rotate-45">+</span>
              </span>
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-muted">{siteSay(locale, i.a)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
