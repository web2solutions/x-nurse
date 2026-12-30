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
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</gu, '\\u003c') }} />
      <h3 className="text-lg font-semibold">{siteSay(locale, 'Perguntas frequentes')}</h3>
      <div className="mt-3 divide-y divide-border border-y border-border">
        {items.map((i) => (
          <details key={i.q} className="group">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">{siteSay(locale, i.q)}</span>
              <span aria-hidden className="text-primary-text transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>
            </summary>
            <p className="pb-4 text-sm leading-relaxed text-muted">{siteSay(locale, i.a)}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
