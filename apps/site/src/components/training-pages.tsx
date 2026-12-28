import { notFound } from 'next/navigation';
import {
  ArrowLeft, ChevronDown, Dumbbell, ListChecks,
} from 'lucide-react';
import { Badge } from '@x-nurse/ui';
import type { ProgramPage } from '@x-nurse/contracts';
import Link from './page-link';
import { siteSay } from '../lib/site-say';
import { catalog } from '../lib/catalog';
import { requestLocale } from '../lib/site-request-locale';
import SiteLocale from '../lib/site-locale';
import { pageMeta } from '../lib/seo';
import { domainGuides } from '../lib/domain-guides';
import { equipmentLabel, muscleLabel, muscleOf } from '../lib/training-scenes';
import { BarStage } from './guides/bar-stage';
import { SheetFrame, SheetHero, sheetStage } from './guides/guide-frame';
import { PropStage } from './guides/prop-stage';
import { StructureArt } from './illustrations';
import { PublicLearningArt } from './UI/public-learning-art';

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

async function ValueList({ values }: { values: LabeledValue[] }) {
  const locale = await requestLocale();
  return (
    // auto-fit: cells tile the strip to the values that exist, never a stretched empty track.
    <dl data-testid="value-list" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-px overflow-hidden rounded-xl border border-border bg-border">
      {values.map((value, at) => (
        <div key={`${value.field}-${at}`} className="bg-card p-4">
          <dt className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {siteSay(locale, fieldText[value.field] ?? value.field)}
            <Badge variant={value.label === 'conflict' ? 'warning' : 'outline'}>
              {siteSay(locale, labelText[value.label])}
            </Badge>
          </dt>
          <dd className="mt-1 text-sm font-medium">{value.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

async function Structure({ structure }: { structure: ProgramPage['structure'] }) {
  const locale = await requestLocale();

  if (structure.length === 0) {
    // Graceful degradation: a designed placeholder instead of a silent gap (007/FR-009).
    return (
      <section data-testid="estrutura-vazia" className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-12 text-center">
        <StructureArt className="w-56 opacity-80" />
        <h2 className="mt-6 flex items-center gap-2 text-lg font-semibold"><ListChecks className="size-5 text-primary" aria-hidden /> {siteSay(locale, 'Estrutura em preparação')}</h2>
        <p className="mt-2 max-w-md text-sm text-muted">
          {siteSay(locale, 'Os dias e exercícios deste programa estão sendo revisados pela curadoria antes de entrar\n          no ar.')}
        </p>
      </section>
    );
  }
  return (
    <section className="mt-10 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="public-kicker">{siteSay(locale, 'Organização do programa')}</p><h2 className="mt-2 text-xl font-semibold">{siteSay(locale, 'Estrutura')}</h2></div>
        <p className="text-sm text-muted">{siteSay(locale, 'Abra cada dia para explorar os exercícios.')}</p>
      </div>
      <dl className="grid grid-cols-3 gap-3" aria-label={siteSay(locale, 'Resumo da estrutura')}>
        {[
          [structure.length, 'dias'],
          [structure.reduce((sum, day) => sum + day.lines.length, 0), siteSay(locale, 'exercícios listados')],
          [structure.reduce((sum, day) => sum + day.lines.reduce((sets, line) => sets + line.setCount, 0), 0), siteSay(locale, 'séries listadas')],
        ].map(([value, label]) => (
          <div key={label} className="public-surface p-4"><dt className="text-xs text-muted">{label}</dt><dd className="mt-2 font-mono text-2xl text-primary tabular-nums">{value}</dd></div>
        ))}
      </dl>
      <div className="grid gap-4 md:grid-cols-2">
        {structure.map((day, dayAt) => (
          <details key={`${day.label}-${dayAt}`} open className="public-surface group overflow-hidden">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-5 marker:hidden [&::-webkit-details-marker]:hidden">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 font-mono text-sm text-primary">{String(dayAt + 1).padStart(2, '0')}</span>
              <h3 className="min-w-0 flex-1 break-words text-base">{day.label}</h3>
              <ChevronDown className="size-4 shrink-0 text-muted group-open:rotate-180" aria-hidden />
            </summary>
            <div className="border-t border-border/70 p-5">
              <ul className="space-y-2 text-sm">
                {day.lines.map((line, at) => (
                  <li key={`${line.exerciseName}-${at}`} className="relative rounded-xl border border-border bg-background/40 p-3 pl-11">
                    <span aria-hidden className="absolute left-3 top-3.5 font-mono text-xs text-primary">{String(at + 1).padStart(2, '0')}</span>
                    <p className="break-words font-medium">{line.exerciseName}</p>
                    <p className="text-muted">
                      {line.setCount} {siteSay(locale, 'séries de')} {line.repLow}–{line.repHigh} {siteSay(locale, 'repetições')}
                      {line.restSeconds !== null ? ` · descanso ${line.restSeconds}s` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

/** The name of a training item, for the hero of its page. */
function TrainingName({ badge, title }: { badge: string; title: string }) {
  return (
    <>
      <Badge variant="outline"><Dumbbell className="size-3.5" aria-hidden /> {badge}</Badge>
      <h1 className="public-display mt-4 break-words text-3xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
    </>
  );
}

const trainingArt = <div className="mx-auto w-48"><PublicLearningArt kind="training" /></div>;

/** Public program page, read from the API on every request (007/FR-009). */
export async function TrainingProgramPage({ id }: { id: string }) {
  const locale = await requestLocale();

  const page = await catalog.publicProgramPage(id);
  if (!page) {
    notFound();
  }
  const title = page.values.find((value) => value.field === 'title')?.value ?? siteSay(locale, 'Programa de treino');
  const loaded = page.structure.some(({ lines }) => lines.length);
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 lg:px-8" data-design="public-training">
      <nav aria-label={siteSay(locale, 'Trilha')} className="mb-6 text-sm text-muted">
        <Link href={SiteLocale.publicPath(await requestLocale(), '/programas')} className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />{siteSay(locale, 'Programas')}
        </Link>
      </nav>
      <SheetHero
        kind="program"
        wide={loaded}
        scene={loaded ? (
          <SheetFrame kind="program" label={siteSay(locale, 'Barra do programa em 3D')}>
            <BarStage programs={[{ title, href: '', days: page.structure }]} color={domainGuides.program.color} linked={false} className={sheetStage} />
          </SheetFrame>
        ) : trainingArt}
      >
        <TrainingName badge={siteSay(locale, 'Programa de treino')} title={title} />
      </SheetHero>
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
    ...await pageMeta(
      page.values.find((value) => value.field === 'title')?.value ?? 'Programa de treino',
      `/programas/${encodeURIComponent(id)}`,
    ),
    robots: page.robots === 'index' ? { index: true } : { index: false },
  };
}

async function ExerciseVideo({ name }: { name: string }) {
  const locale = await requestLocale();

  const video = await catalog.publicExerciseVideo(name);
  if (video?.available) {
    return (
      <section>
        <h2 className="mb-3 text-xl font-semibold">{siteSay(locale, 'Vídeo')}</h2>
        <p className="text-sm text-muted">{siteSay(locale, 'O arquivo está no servidor (')}{video.byteLength} bytes, {video.contentType}).</p>
      </section>
    );
  }
  return (
    <section data-testid="exercise-video-empty">
      <h2 className="mb-3 text-xl font-semibold">{siteSay(locale, 'Vídeo')}</h2>
      <p className="text-sm text-muted">{siteSay(locale, 'O vídeo fica no servidor. Este exercício não tem um arquivo com direitos liberados.')}</p>
    </section>
  );
}

/** Public exercise page, read from the API on every request (007/FR-009). */
export async function TrainingExercisePage({ name }: { name: string }) {
  const locale = await requestLocale();

  const page = await catalog.publicExercisePage(name);
  if (!page) {
    notFound();
  }
  const title = page.values.find((value) => value.field === 'name')?.value ?? name;
  // A field with two published values stays out of the scene; the list below labels both.
  const read = (field: string) => {
    const values = page.values.filter((value) => value.field === field);
    return values.length === 1 ? values[0]!.value : null;
  };
  const muscle = muscleOf(read('primaryMuscle'));
  const equipment = equipmentLabel(read('equipment'));
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 lg:px-8" data-design="public-training">
      <nav aria-label={siteSay(locale, 'Trilha')} className="mb-6 text-sm text-muted">
        <Link href={SiteLocale.publicPath(await requestLocale(), '/exercicios')} className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />{siteSay(locale, 'Exercícios')}
        </Link>
      </nav>
      <SheetHero
        kind="exercise"
        scene={muscle ? (
          <SheetFrame kind="exercise" label={siteSay(locale, 'Músculo do exercício')}>
            <PropStage prop={{ kind: 'body', color: domainGuides.exercise.color, lit: muscle }} label={`${siteSay(locale, 'Corpo com')} ${siteSay(locale, muscleLabel(muscle))} ${siteSay(locale, 'em destaque em 3D')}`} className={sheetStage} />
          </SheetFrame>
        ) : trainingArt}
      >
        <TrainingName badge={siteSay(locale, 'Exercício')} title={title} />
        {muscle ? <p className="public-display mt-6 text-3xl text-[var(--domain)] sm:text-4xl" data-testid="sheet-muscle">{siteSay(locale, muscleLabel(muscle))}</p> : null}
        {muscle && equipment ? <p className="public-display mt-2 text-xl">{equipment}</p> : null}
      </SheetHero>
      <div className="mt-8 space-y-8">
        <ValueList values={page.values} />
        <ExerciseVideo name={name} />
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
    ...await pageMeta(
      page.values.find((value) => value.field === 'name')?.value ?? name,
      `/exercicios/${encodeURIComponent(name)}`,
    ),
    robots: page.robots === 'index' ? { index: true } : { index: false },
  };
}
