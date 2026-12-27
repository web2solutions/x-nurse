import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  ArrowLeftRight, Blend, CalendarClock, Calculator, LineChart, Repeat, TrendingUp,
} from 'lucide-react';
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader,
} from '@x-nurse/ui';
import { requestLocale } from '../../lib/site-request-locale';
import { siteSay } from '../../lib/site-say';
import { pageMeta } from '../../lib/seo';
import { ReconstitutionCalc } from '../../components/reconstitution-calc';
import {
  AccumulationTool, BlendTool, ConverterTool, DiscardTool, LadderTool, ReverseTool,
} from '../../components/tools';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta('Calculadoras', '/calculadoras');
}

type Tool = { id: string; icon: ReactNode; title: string; text: string; body: ReactNode };

const tools: Tool[] = [
  {
    id: 'blend', icon: <Blend />, title: 'Blend U-100', text: 'Dois ou mais peptídeos no mesmo frasco: quanto de cada componente há nas unidades aspiradas.', body: <BlendTool />,
  },
  {
    id: 'conversor', icon: <ArrowLeftRight />, title: 'Conversor mg · mcg · UI', text: 'Converta massa, UI com o fator do rótulo e unidades entre seringas U-40, U-100, U-200 e U-300.', body: <ConverterTool />,
  },
  {
    id: 'reversa', icon: <Repeat />, title: 'Unidades para quantidade', text: 'Quanto há nas unidades que você aspirou, e quantas aplicações o frasco rende.', body: <ReverseTool />,
  },
  {
    id: 'titulacao', icon: <TrendingUp />, title: 'Titulação semanal', text: 'Escada de degraus com datas, a partir dos valores que você escrever.', body: <LadderTool />,
  },
  {
    id: 'descarte', icon: <CalendarClock />, title: 'Data de descarte', text: 'Até quando usar o frasco misturado, a partir do dia da mistura.', body: <DiscardTool />,
  },
  {
    id: 'acumulo', icon: <LineChart />, title: 'Meia-vida e acúmulo', text: 'Modelo de como aplicações repetidas se somam, a partir da meia-vida.', body: <AccumulationTool />,
  },
];

export default async function Page() {
  const locale = await requestLocale();

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-tools">
      <PageHeader eyebrow={siteSay(locale, 'Ferramentas')} title={siteSay(locale, 'Calculadoras')} description={siteSay(locale, 'Contas feitas no seu navegador. Nada do que você digita sai do seu aparelho.')} />
      <nav aria-label={siteSay(locale, 'Calculadoras nesta página')} className="mt-6 flex flex-wrap gap-1.5">
        <a href="#concentracao" className="rounded-full border border-border px-3 py-1 text-xs text-muted hover:bg-elevated hover:text-foreground">{siteSay(locale, 'Concentração e seringa')}</a>
        {tools.map((t) => <a key={t.id} href={`#${t.id}`} className="rounded-full border border-border px-3 py-1 text-xs text-muted hover:bg-elevated hover:text-foreground">{siteSay(locale, t.title)}</a>)}
      </nav>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Card id="concentracao" className="public-surface scroll-mt-28 lg:col-span-2">
          <CardHeader className="border-b border-border/70">
            <div className="flex items-center gap-2"><Calculator className="size-5 text-primary" aria-hidden /><CardTitle>{siteSay(locale, 'Concentração e seringa U-100')}</CardTitle></div>
            <CardDescription>
              {siteSay(locale, 'Informe o conteúdo do frasco, o volume de água e a dose desejada.')}
            </CardDescription>
          </CardHeader>
          <CardContent><ReconstitutionCalc /></CardContent>
        </Card>
        {tools.map((t) => (
          <Card key={t.id} id={t.id} className="public-surface scroll-mt-28">
            <CardHeader className="border-b border-border/70">
              <div className="flex items-center gap-2"><span className="text-primary [&_svg]:size-5" aria-hidden>{t.icon}</span><CardTitle>{siteSay(locale, t.title)}</CardTitle></div>
              <CardDescription>{siteSay(locale, t.text)}</CardDescription>
            </CardHeader>
            <CardContent>{t.body}</CardContent>
          </Card>
        ))}
      </div>
    </main>
  );
}
