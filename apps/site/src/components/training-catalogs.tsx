import Link from 'next/link';
import { ArrowUpRight, Dumbbell, ListChecks } from 'lucide-react';
import { PageHeader } from '@x-nurse/ui';
import type { PublicExerciseCatalog, PublicProgramCatalog } from '@x-nurse/contracts';

const content = {
  exercises: {
    eyebrow: 'Biblioteca de treino',
    title: 'Exercícios',
    description: 'Explore a biblioteca e abra cada exercício para consultar seus dados públicos.',
    emptyTitle: 'Nenhum exercício público disponível',
    emptyText: 'Quando um exercício estiver disponível, ele aparecerá aqui.',
    action: 'Ver exercício',
  },
  programs: {
    eyebrow: 'Biblioteca de treino',
    title: 'Programas',
    description: 'Conheça os programas públicos e consulte a estrutura de dias e exercícios.',
    emptyTitle: 'Nenhum programa público disponível',
    emptyText: 'Quando um programa estiver disponível, ele aparecerá aqui.',
    action: 'Ver programa',
  },
} as const;

type TrainingCatalogProps = {
  kind: 'exercises';
  catalog: PublicExerciseCatalog;
} | {
  kind: 'programs';
  catalog: PublicProgramCatalog;
};

/** Real public catalog navigation, rendered from the API on every request (007/FR-015). */
export function TrainingCatalog(props: TrainingCatalogProps) {
  const copy = content[props.kind];
  const entries = props.kind === 'exercises'
    ? props.catalog.exercises.map((exercise) => ({
      key: exercise.normalizedName,
      title: exercise.name,
      href: `/exercicios/${encodeURIComponent(exercise.normalizedName)}`,
    }))
    : props.catalog.programs.map((program) => ({
      key: program.id,
      title: program.title,
      href: `/programas/${encodeURIComponent(program.id)}`,
    }));

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-training-catalog">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.description} />
      {entries.length === 0 ? (
        <section
          className="mt-8 rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center"
          data-testid={`empty-${props.kind}`}
        >
          {props.kind === 'exercises'
            ? <Dumbbell className="mx-auto size-8 text-primary" aria-hidden />
            : <ListChecks className="mx-auto size-8 text-primary" aria-hidden />}
          <h2 className="mt-4 text-lg font-semibold">{copy.emptyTitle}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">{copy.emptyText}</p>
        </section>
      ) : (
        <ul className="mt-8 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => (
            <li key={entry.key}>
              <Link
                href={entry.href}
                className="group flex min-h-40 h-full flex-col justify-between rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
              >
                <span className="grid size-10 place-items-center rounded-xl border border-primary/30 bg-primary/10 text-primary" aria-hidden>
                  {props.kind === 'exercises' ? <Dumbbell className="size-5" /> : <ListChecks className="size-5" />}
                </span>
                <span className="mt-8">
                  <span className="block break-words text-lg font-semibold">{entry.title}</span>
                  <span className="mt-2 inline-flex items-center gap-1 text-sm text-primary">
                    {copy.action}
                    <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
