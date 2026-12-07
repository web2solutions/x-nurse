import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Dumbbell } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle, Disclaimer } from '@x-nurse/ui';
import type { ProgramPage } from '@x-nurse/contracts';
import { catalog } from '../lib/catalog';

type LabeledValue = ProgramPage['values'][number];

const labelText: Record<LabeledValue['label'], string> = {
  working: 'conteúdo editorial',
  snapshot: 'importado',
  default: 'padrão',
  estimate: 'estimativa',
  conflict: 'em conflito',
  gap: 'sem dado',
};

const fieldText: Record<string, string> = {
  title: 'Nome do programa',
  days: 'Primeiro dia',
  name: 'Exercício',
  primaryMuscle: 'Músculo principal',
  equipment: 'Equipamento',
};

function ValueList({ values }: { values: LabeledValue[] }) {
  return (
    <dl className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
      {values.map((value, at) => (
        <div key={`${value.field}-${at}`} className="bg-card p-4">
          <dt className="flex items-center gap-2 text-xs text-subtle">
            {fieldText[value.field] ?? value.field}
            <Badge variant={value.label === 'conflict' ? 'warning' : 'outline'}>
              {labelText[value.label]}
            </Badge>
          </dt>
          <dd className="mt-1 text-sm font-medium">{value.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function Structure({ structure }: { structure: ProgramPage['structure'] }) {
  if (structure.length === 0) {
    return null;
  }
  return (
    <section className="mt-10 space-y-4">
      <h2 className="text-xl font-semibold">Estrutura</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {structure.map((day) => (
          <Card key={day.label}>
            <CardHeader><CardTitle>{day.label}</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm">
                {day.lines.map((line, at) => (
                  <li key={`${line.exerciseName}-${at}`} className="rounded-lg border border-border p-2.5">
                    <p className="font-medium">{line.exerciseName}</p>
                    <p className="text-muted">
                      {line.setCount} séries de {line.repLow}–{line.repHigh} repetições
                      {line.restSeconds !== null ? ` · descanso ${line.restSeconds}s` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}

/** Public program page, read from the API on every request (007/FR-009). */
export async function TrainingProgramPage({ id }: { id: string }) {
  const page = await catalog.publicProgramPage(id);
  if (!page) {
    notFound();
  }
  const title = page.values.find((value) => value.field === 'title')?.value ?? 'Programa de treino';
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 lg:px-8">
      <nav aria-label="Trilha" className="mb-6 text-sm text-muted">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />Início
        </Link>
      </nav>
      <header className="border-b border-border pb-8">
        <Badge variant="outline"><Dumbbell className="size-3.5" aria-hidden /> Programa de treino</Badge>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight">{title}</h1>
      </header>
      <div className="mt-8 space-y-8">
        <ValueList values={page.values} />
        <Structure structure={page.structure} />
        <Disclaimer />
      </div>
    </main>
  );
}

export async function programMeta(id: string) {
  const page = await catalog.publicProgramPage(id);
  if (!page) {
    return {};
  }
  return {
    title: page.values.find((value) => value.field === 'title')?.value ?? 'Programa de treino',
    robots: page.robots === 'index' ? { index: true } : { index: false },
  };
}

/** Public exercise page, read from the API on every request (007/FR-009). */
export async function TrainingExercisePage({ name }: { name: string }) {
  const page = await catalog.publicExercisePage(name);
  if (!page) {
    notFound();
  }
  const title = page.values.find((value) => value.field === 'name')?.value ?? name;
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 lg:px-8">
      <nav aria-label="Trilha" className="mb-6 text-sm text-muted">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />Início
        </Link>
      </nav>
      <header className="border-b border-border pb-8">
        <Badge variant="outline"><Dumbbell className="size-3.5" aria-hidden /> Exercício</Badge>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight">{title}</h1>
      </header>
      <div className="mt-8 space-y-8">
        <ValueList values={page.values} />
        <Disclaimer />
      </div>
    </main>
  );
}

export async function exerciseMeta(name: string) {
  const page = await catalog.publicExercisePage(name);
  if (!page) {
    return {};
  }
  return {
    title: page.values.find((value) => value.field === 'name')?.value ?? name,
    robots: page.robots === 'index' ? { index: true } : { index: false },
  };
}
