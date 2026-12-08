import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Dumbbell, ListChecks } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@x-nurse/ui';
import type { ProgramPage } from '@x-nurse/contracts';
import { catalog } from '../lib/catalog';
import { ArtPanel, StructureArt, TrainingGlyph } from './illustrations';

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
    // auto-fit: cells tile the strip to the values that exist, never a stretched empty track.
    <dl data-testid="value-list" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-px overflow-hidden rounded-xl border border-border bg-border">
      {values.map((value, at) => (
        <div key={`${value.field}-${at}`} className="bg-card p-4">
          <dt className="flex flex-wrap items-center gap-2 text-xs text-muted">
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
    // Graceful degradation: a designed placeholder instead of a silent gap (007/FR-009).
    return (
      <section data-testid="estrutura-vazia" className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-12 text-center">
        <StructureArt className="w-56 opacity-80" />
        <h2 className="mt-6 flex items-center gap-2 text-lg font-semibold"><ListChecks className="size-5 text-primary" aria-hidden /> Estrutura em preparação</h2>
        <p className="mt-2 max-w-md text-sm text-muted">
          Os dias e exercícios deste programa estão sendo revisados pela curadoria antes de entrar no ar.
        </p>
      </section>
    );
  }
  return (
    <section className="mt-10 space-y-4">
      <h2 className="text-xl font-semibold">Estrutura</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {structure.map((day) => (
          <Card key={day.label}>
            <CardHeader>
              <div className="flex items-center gap-2"><Dumbbell className="size-4 text-primary" aria-hidden /><CardTitle>{day.label}</CardTitle></div>
            </CardHeader>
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

/** Header block with the deterministic training glyph, shared by both public training pages. */
function TrainingHeader({ badge, title, seed }: { badge: string; title: string; seed: string }) {
  return (
    <header className="grid items-center gap-6 border-b border-border pb-8 lg:grid-cols-[1fr_auto]">
      <div className="min-w-0">
        <Badge variant="outline"><Dumbbell className="size-3.5" aria-hidden /> {badge}</Badge>
        <h1 className="public-display mt-4 break-words text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
      </div>
      <div className="hidden lg:block">
        <ArtPanel className="w-40"><TrainingGlyph seed={seed} className="mx-auto size-20" /></ArtPanel>
      </div>
    </header>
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
    <main className="mx-auto w-full max-w-5xl px-4 py-8 lg:px-8" data-design="public-training">
      <nav aria-label="Trilha" className="mb-6 text-sm text-muted">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />Início
        </Link>
      </nav>
      <TrainingHeader badge="Programa de treino" title={title} seed={id} />
      <div className="mt-8 space-y-8">
        <ValueList values={page.values} />
        <Structure structure={page.structure} />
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
    <main className="mx-auto w-full max-w-3xl px-4 py-8 lg:px-8" data-design="public-training">
      <nav aria-label="Trilha" className="mb-6 text-sm text-muted">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />Início
        </Link>
      </nav>
      <TrainingHeader badge="Exercício" title={title} seed={title} />
      <div className="mt-8 space-y-8">
        <ValueList values={page.values} />
        <ExerciseVideo name={name} />
      </div>
    </main>
  );
}

async function ExerciseVideo({ name }: { name: string }) {
  const video = await catalog.publicExerciseVideo(name);
  if (video?.available) {
    return (
      <section>
        <h2 className="mb-3 text-xl font-semibold">Vídeo</h2>
        <p className="text-sm text-muted">O arquivo está no servidor ({video.byteLength} bytes, {video.contentType}).</p>
      </section>
    );
  }
  return (
    <section data-testid="exercise-video-empty">
      <h2 className="mb-3 text-xl font-semibold">Vídeo</h2>
      <p className="text-sm text-muted">O vídeo fica no servidor. Este exercício não tem um arquivo com direitos liberados.</p>
    </section>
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
