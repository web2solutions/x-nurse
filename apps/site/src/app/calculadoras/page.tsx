import type { Metadata } from 'next';
import { ArrowLeftRight, Blend, Calculator, LineChart } from 'lucide-react';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Disclaimer, PageHeader } from '@x-nurse/ui';
import { ReconstitutionCalc } from '../../components/reconstitution-calc';

export const metadata: Metadata = { title: 'Calculadoras' };

const others = [
  { icon: <Blend />, title: 'Blend U-100', text: 'Dois ou mais peptídeos no mesmo frasco: unidades por componente.' },
  { icon: <ArrowLeftRight />, title: 'Conversor mg · mcg · UI', text: 'Converta unidades de massa e unidades internacionais.' },
  { icon: <LineChart />, title: 'Titulação GLP-1', text: 'Escalonamento semanal de dose com datas e quantidade por frasco.' },
];

export default function Page() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-10 lg:px-8">
      <PageHeader eyebrow="Ferramentas" title="Calculadoras" description="Contas feitas no seu navegador. Nada do que você digita sai do seu aparelho." />
      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2"><Calculator className="size-5 text-primary" aria-hidden /><CardTitle>Concentração e seringa U-100</CardTitle></div>
            <CardDescription>Informe o conteúdo do frasco, o volume de água e a dose desejada.</CardDescription>
          </CardHeader>
          <CardContent><ReconstitutionCalc /></CardContent>
        </Card>
        <div className="space-y-3">
          {others.map((o) => (
            <Card key={o.title} className="opacity-90">
              <CardContent className="flex gap-4 pt-5">
                <span className="h-fit rounded-lg bg-elevated p-2 text-muted [&_svg]:size-5">{o.icon}</span>
                <div>
                  <p className="flex items-center gap-2 font-medium">{o.title}<Badge variant="secondary">Fora da POC</Badge></p>
                  <p className="mt-1 text-sm text-muted">{o.text}</p>
                </div>
              </CardContent>
            </Card>
          ))}
          <Disclaimer />
        </div>
      </div>
    </main>
  );
}
