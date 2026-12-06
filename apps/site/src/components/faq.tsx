/** Public FAQ (trust layer). Answers repeat only what the site already states elsewhere. */
const items = [
  {
    q: 'O x-nurse é grátis?',
    a: 'Sim. O app e as calculadoras são gratuitos, sem período de teste e sem cartão.',
  },
  {
    q: 'O site recomenda doses ou substâncias?',
    a: 'Não. Todo o conteúdo é informativo: o x-nurse registra e calcula, mas não prescreve nem substitui orientação médica. Nenhuma faixa de dose do catálogo é uma recomendação de uso.',
  },
  {
    q: 'O que eu digito nas calculadoras é enviado para algum servidor?',
    a: 'Não. As contas acontecem no seu navegador e os valores nunca saem do seu aparelho.',
  },
  {
    q: 'Quem vê meus dados de saúde no app?',
    a: 'Peso, exames e fotos ficam cifrados por grupo. Nem a equipe do x-nurse consegue ver sem um motivo registrado.',
  },
  {
    q: 'O x-nurse vende peptídeos ou suplementos?',
    a: 'Não. O catálogo é apenas uma referência informativa; não há vendas, preços ou links de fornecedores.',
  },
];

export function Faq() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({ '@type': 'Question', name: i.q, acceptedAnswer: { '@type': 'Answer', text: i.a } })),
  };
  return (
    <section aria-labelledby="faq-titulo" className="mx-auto mt-20 max-w-7xl px-4 lg:px-8">
      {/* eslint-disable-next-line react/no-danger */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</gu, '\\u003c') }} />
      <div className="max-w-2xl">
        <p className="text-xs font-medium uppercase tracking-wider text-primary">Perguntas frequentes</p>
        <h2 id="faq-titulo" className="mt-1 text-2xl font-semibold tracking-tight">Antes de começar</h2>
      </div>
      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        {items.map((i) => (
          <details key={i.q} className="group rounded-xl border border-border bg-card p-4 open:border-primary/30">
            <summary className="cursor-pointer list-none text-sm font-medium marker:hidden [&::-webkit-details-marker]:hidden">
              <span className="flex items-center justify-between gap-3">
                {i.q}
                <span aria-hidden className="text-primary transition-transform group-open:rotate-45">+</span>
              </span>
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-muted">{i.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
