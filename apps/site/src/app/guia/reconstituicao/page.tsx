import type { Metadata } from 'next';
import { Check, X } from 'lucide-react';
import Link from '../../../components/page-link';
import { GuideArticle, Term, type ArticleSection } from '../../../components/guide-article';
import { SettleTimer } from '../../../components/settle-timer';

export const metadata: Metadata = {
  title: 'Guia de reconstituição',
  description: 'Passo a passo para misturar o pó com o diluente, tabela de concentrações e cuidados de conservação.',
};

const steps: Array<[string, string]> = [
  ['Separe o material', 'Frasco, diluente indicado na ficha, seringa para aspirar, álcool 70% e superfície limpa.'],
  ['Higienize', 'Lave as mãos. Passe álcool na tampa de borracha dos dois frascos e deixe secar.'],
  ['Aspire o diluente', 'Puxe a quantidade de diluente escolhida. A ficha e a calculadora mostram o efeito de cada volume.'],
  ['Escorra pela parede', 'Injete o diluente devagar, apontando para a parede de vidro, não diretamente sobre o pó.'],
  ['Deixe dissolver', 'Espere o pó se dissolver. Gire o frasco suavemente se preciso; não agite.'],
  ['Confira e identifique', 'A solução deve ficar límpida. Anote no frasco a data da mistura e a concentração.'],
];

const loads = [2, 5, 10];
const waters = [1, 2, 3];

const pairs: Array<[string, string]> = [
  ['Escorrer o diluente pela parede do frasco', 'Jogar o jato direto no pó'],
  ['Girar suavemente até dissolver', 'Agitar o frasco com força'],
  ['Anotar data e concentração no frasco', 'Confiar na memória para saber quando misturou'],
  ['Guardar na geladeira após misturar', 'Deixar o frasco misturado em temperatura ambiente'],
  ['Usar seringa nova a cada aplicação', 'Reaproveitar agulha ou seringa'],
  ['Descartar solução turva ou com partículas', 'Usar mesmo assim, se a aparência mudou'],
];

const looks: Array<[string, string, string]> = [
  ['Límpida e incolor', 'Esperado para a maioria dos itens', 'ok'],
  ['Leve espuma que some em minutos', 'Comum após o diluente escorrer; aguarde', 'ok'],
  ['Turva ou leitosa', 'Não esperado; não usar', 'bad'],
  ['Partículas ou fios visíveis', 'Não esperado; não usar', 'bad'],
  ['Mudou de cor', 'Não esperado; não usar', 'bad'],
];

const faq: Array<[string, string]> = [
  ['Quanto diluente devo usar?', 'O volume não muda a quantidade do item, só a concentração. Mais diluente deixa cada unidade da seringa com menos substância, o que facilita medir doses pequenas. A ficha mostra os volumes citados.'],
  ['Posso usar água da torneira ou soro?', 'Não. Use o diluente estéril indicado na ficha. Água bacteriostática tem conservante para frascos de uso múltiplo.'],
  ['Formou espuma, e agora?', 'Espere alguns minutos parado na geladeira; a espuma costuma desaparecer. Não agite para acelerar.'],
  ['Quanto tempo dura depois de misturar?', 'Depende do item. A ficha mostra os dias citados para o frasco misturado, e a calculadora de descarte faz a conta da data.'],
];

export default function Page() {
  const sections: ArticleSection[] = [
    {
      id: 'passos',
      title: 'Passo a passo',
      body: (
        <ol className="space-y-3">
          {steps.map(([t, d], i) => (
            <li key={t} className="flex gap-4 rounded-xl border border-border p-4">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 font-mono text-sm font-semibold text-primary">{i + 1}</span>
              <span><strong>{t}</strong><span className="mt-1 block">{d}</span></span>
            </li>
          ))}
        </ol>
      ),
    },
    {
      id: 'dissolver',
      title: 'Tempo para dissolver',
      body: (
        <>
          <p>Use o cronômetro enquanto o pó se dissolve. Ele roda só no seu navegador.</p>
          <SettleTimer />
        </>
      ),
    },
    {
      id: 'concentracoes',
      title: 'Tabela de concentrações',
      body: (
        <>
          <p>
            A <Term id="concentracao">concentração</Term> é a massa do frasco dividida pelo volume de
            diluente. Na seringa <Term id="u-100">U-100</Term>, 10 unidades são 0,1 mL.
          </p>
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full min-w-[480px] text-left">
              <caption className="sr-only">Concentração por massa do frasco e volume de diluente</caption>
              <thead className="bg-surface text-xs uppercase tracking-wider">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Frasco</th>
                  {waters.map((w) => <th key={w} scope="col" className="px-4 py-3 font-medium">{w} mL de diluente</th>)}
                </tr>
              </thead>
              <tbody>
                {loads.map((mg) => (
                  <tr key={mg} className="border-t border-border">
                    <th scope="row" className="px-4 py-3 font-medium text-foreground">{mg} mg</th>
                    {waters.map((w) => {
                      const perMl = mg / w;
                      return (
                        <td key={w} className="px-4 py-3">
                          <span className="block font-mono text-foreground">{perMl.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mg/mL</span>
                          <span className="text-xs">{(perMl * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mcg a cada 10 U</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p><Link href="/calculadoras" className="text-primary hover:underline">Faça a conta com os seus valores nas calculadoras</Link>.</p>
        </>
      ),
    },
    {
      id: 'certo-errado',
      title: 'Certo e errado',
      body: (
        <ul className="grid gap-2">
          {pairs.map(([ok, bad]) => (
            <li key={ok} className="grid gap-2 sm:grid-cols-2">
              <span className="flex gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3"><Check className="size-4 shrink-0 text-emerald-500" aria-label="Certo" />{ok}</span>
              <span className="flex gap-2 rounded-xl border border-red-500/30 bg-red-500/5 p-3"><X className="size-4 shrink-0 text-red-500" aria-label="Errado" />{bad}</span>
            </li>
          ))}
        </ul>
      ),
    },
    {
      id: 'aparencia',
      title: 'Aparência do frasco',
      body: (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[420px] text-left">
            <caption className="sr-only">O que a aparência da solução indica</caption>
            <thead className="bg-surface text-xs uppercase tracking-wider"><tr><th scope="col" className="px-4 py-3 font-medium">Aparência</th><th scope="col" className="px-4 py-3 font-medium">O que fazer</th></tr></thead>
            <tbody>
              {looks.map(([look, act, tone]) => (
                <tr key={look} className="border-t border-border">
                  <th scope="row" className="px-4 py-3 font-medium text-foreground">{look}</th>
                  <td className={tone === 'bad' ? 'px-4 py-3 text-red-500' : 'px-4 py-3'}>{act}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ),
    },
    {
      id: 'conservar',
      title: 'Conservar e descartar',
      body: (
        <p>
          Depois de misturar, guarde na geladeira, longe da luz, e use dentro dos dias citados na
          ficha.
          Com <Term id="agua-bacteriostatica">água bacteriostática</Term> o frasco pode ser usado mais
          de uma vez, sempre com <Term id="assepsia">assepsia</Term>. A{' '}
          <Link href="/calculadoras#descarte" className="text-primary hover:underline">calculadora de descarte</Link>{' '}
          mostra a data limite a partir do dia da mistura.
        </p>
      ),
    },
    {
      id: 'perguntas',
      title: 'Perguntas frequentes',
      body: (
        <div className="space-y-2">
          {faq.map(([q, a]) => (
            <details key={q} className="rounded-xl border border-border p-4">
              <summary className="cursor-pointer font-medium text-foreground">{q}</summary>
              <p className="mt-2">{a}</p>
            </details>
          ))}
        </div>
      ),
    },
  ];
  return (
    <GuideArticle
      design="public-guide-reconstitution"
      eyebrow="Guia"
      title="Reconstituição passo a passo"
      description="Como misturar o pó com o diluente, conferir a solução e conservar o frasco. Conteúdo educativo; siga a ficha de cada item."
      sections={sections}
    />
  );
}
