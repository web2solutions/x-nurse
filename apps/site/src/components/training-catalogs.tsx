import type { CSSProperties } from 'react';
import { Dumbbell, ListChecks } from 'lucide-react';
import { PageHeader, cn } from '@x-nurse/ui';
import { PropArt } from '@x-nurse/ui/scenes';
import type { PublicExerciseCatalog, PublicProgramCatalog } from '@x-nurse/contracts';
import Link from './page-link';
import { siteSay } from '../lib/site-say';
import { domainGuides } from '../lib/domain-guides';
import { requestLocale } from '../lib/site-request-locale';
import {
  bodyExercises, bodyGroups, partId, type BodyExercise,
} from '../lib/training-scenes';
import { BodyStage } from './guides/body-stage';
import { OpeningFrame } from './guides/guide-frame';
import { trainingCard as card } from './guides/training-card';
import { ProgramList } from './program-list';

const content = {
  exercises: {
    eyebrow: 'Biblioteca de treino',
    title: 'Exercícios',
    description: 'Explore a biblioteca e abra cada exercício para consultar seus dados públicos.',
    emptyTitle: 'Nenhum exercício público disponível',
    emptyText: 'Quando um exercício estiver disponível, ele aparecerá aqui.',
  },
  programs: {
    eyebrow: 'Biblioteca de treino',
    title: 'Programas',
    description: 'Conheça os programas públicos e consulte a estrutura de dias e exercícios.',
    emptyTitle: 'Nenhum programa público disponível',
    emptyText: 'Quando um programa estiver disponível, ele aparecerá aqui.',
  },
} as const;

type TrainingCatalogProps = {
  kind: 'exercises';
  catalog: PublicExerciseCatalog;
} | {
  kind: 'programs';
  catalog: PublicProgramCatalog;
};

/** The body map, then one shelf of exercises for each group of the body (005/FR-029). */
async function ExerciseList({ exercises }: { exercises: BodyExercise[] }) {
  const locale = await requestLocale();

  const { color } = domainGuides.exercise;
  const parts = bodyGroups(exercises);
  const mapped = parts.some(({ muscle }) => muscle);
  return (
    <>
      <OpeningFrame kind="exercise" title={exercises.length === 1 ? siteSay(locale, 'Exercício') : siteSay(locale, 'Exercícios')} total={exercises.length} guide={mapped} overlap={false}>
        {mapped ? <BodyStage parts={parts} color={color} jump className="h-[min(60svh,34rem)] min-h-96" /> : null}
      </OpeningFrame>
      {parts.map(({ muscle, label, exercises: own }) => (
        <section key={label} id={partId(muscle)} className="mt-10 scroll-mt-24" aria-labelledby={`${partId(muscle)}-nome`}>
          {mapped ? <h2 id={`${partId(muscle)}-nome`} className="public-display flex items-baseline gap-3 text-2xl sm:text-4xl">{label}<span className="text-lg text-[var(--domain)]">{own.length}</span></h2> : <h2 id={`${partId(muscle)}-nome`} className="sr-only">{siteSay(locale, 'Todos')}</h2>}
          <ul className="mt-4 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {own.map((exercise) => (
              <li key={exercise.href}>
                <Link href={exercise.href} className={cn(card, 'flex-row items-center gap-4')}>
                  <span className="min-w-0">
                    <span className="public-display block break-words text-xl">{exercise.name}</span>
                    {exercise.equipment ? <span className="mt-1 block text-sm text-muted">{exercise.equipment}</span> : null}
                  </span>
                  {muscle
                    ? <PropArt prop={{ kind: 'body', color, lit: muscle }} className="h-36 shrink-0" />
                    : <Dumbbell className="size-10 shrink-0 text-[var(--domain)]" aria-hidden />}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Real public catalog navigation, rendered from the API on every request (007/FR-015). */
export async function TrainingCatalog(props: TrainingCatalogProps) {
  const { kind, catalog } = props;
  const locale = await requestLocale();
  const copy = content[kind];
  const total = kind === 'exercises' ? catalog.exercises.length : catalog.programs.length;
  return (
    <main
      style={{ '--domain': domainGuides[kind === 'exercises' ? 'exercise' : 'program'].color } as CSSProperties}
      className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8"
      data-design="public-training-catalog"
    >
      {total === 0 ? (
        <>
          <PageHeader
            eyebrow={siteSay(locale, copy.eyebrow)}
            title={siteSay(locale, copy.title)}
            description={siteSay(locale, copy.description)}
          />
          <section
            className="mt-8 rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center"
            data-testid={`empty-${kind}`}
          >
            {kind === 'exercises'
              ? <Dumbbell className="mx-auto size-8 text-primary" aria-hidden />
              : <ListChecks className="mx-auto size-8 text-primary" aria-hidden />}
            <h2 className="mt-4 text-lg font-semibold">{siteSay(locale, copy.emptyTitle)}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">{siteSay(locale, copy.emptyText)}</p>
          </section>
        </>
      ) : null}
      {total > 0 && kind === 'exercises' ? <ExerciseList exercises={bodyExercises(catalog, locale)} /> : null}
      {total > 0 && kind === 'programs' ? <ProgramList programs={catalog.programs} /> : null}
    </main>
  );
}
