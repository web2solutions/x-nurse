import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { CatalogEntryView } from '@x-nurse/contracts';
import {
  Badge, Button, Card, PageHeader,
} from '@x-nurse/ui';
import {
  AtlasCredit, DomainStage, PropArt, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { Skeleton } from '../../skeletons';
import { useToken } from '../training-hooks';
import {
  Chips, Figure, TrainerNav, gearText, levelText, muscleText, patternText, useCatalog, LoadFailed,
} from './kit';
import { say } from '../../say';

const bodyColor = '#ff7a66';
const bodyMuscles = ['chest', 'back', 'shoulders', 'arms', 'core', 'glutes', 'legs'] as const;
type BodyMuscle = (typeof bodyMuscles)[number];
const isBodyMuscle = (value: string | null): value is BodyMuscle => (
  bodyMuscles.some((muscle) => muscle === value)
);

const filters = ['musculo', 'equipamento', 'padrao', 'nivel'] as const;
type Filter = (typeof filters)[number];

const matches = (entry: CatalogEntryView, chosen: Record<Filter, string | null>): boolean => (
  (chosen.musculo === null || entry.primaryMuscle === chosen.musculo)
  && (chosen.equipamento === null || entry.equipment === chosen.equipamento)
  && (chosen.padrao === null || entry.pattern === chosen.padrao)
  && (chosen.nivel === null || entry.level === chosen.nivel)
);

/** The catalog (016/FR-001, FR-011): touch the body or a chip; every exercise has a drawing. */
export function TrainingExercisesPage() {
  const token = useToken();
  const { catalog, entries } = useCatalog(token);
  const [params, setParams] = useSearchParams();
  const [all, setAll] = useState(false);
  // The filters live in state, read once from the address; the address only mirrors them,
  // so taps in quick succession each build on the one before.
  const [chosen, setChosen] = useState(() => Object.fromEntries(
    filters.map((key) => [key, params.get(key)]),
  ) as Record<Filter, string | null>);
  useEffect(() => {
    const next = new URLSearchParams();
    filters.forEach((key) => {
      const value = chosen[key];
      if (value !== null) next.set(key, value);
    });
    setParams(next, { replace: true });
  }, [chosen, setParams]);
  const put = (key: Filter, value: string | null) => {
    setChosen((current) => ({
      ...current,
      [key]: value === null || current[key] === value ? null : value,
    }));
  };
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase('pt-BR');
  const shown = entries.filter((entry) => (
    matches(entry, chosen)
    && (needle === '' || entry.name.toLocaleLowerCase('pt-BR').includes(needle))
  ));
  const spec = useMemo<SceneSpec>(() => ({ kind: 'body', color: bodyColor, muscles: [...bodyMuscles] }), []);
  const muscleAt = isBodyMuscle(chosen.musculo) ? bodyMuscles.indexOf(chosen.musculo) : null;
  const visible = all ? shown : shown.slice(0, 48);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <TrainerNav />
      <PageHeader title={say('Exercícios')} description={`${entries.length}${say(' exercícios ilustrados, com passos, dicas e alternativas.')}`} />
      <label className="block text-sm font-medium" htmlFor="exercise-search">{say('Buscar exercício')}</label>
      <input
        id="exercise-search"
        data-testid="exercise-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={say('Nome do exercício')}
        className="h-10 w-full max-w-md rounded-lg border border-input bg-surface px-3 text-sm"
      />
      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        <aside className="space-y-4">
          <Card className="overflow-hidden p-0">
            <DomainStage
              spec={spec}
              label={say('Corpo em 3D: toque em um músculo para filtrar os exercícios')}
              selected={muscleAt}
              onPick={(index) => put('musculo', index === null ? null : bodyMuscles[index] ?? null)}
              nameOf={(index) => muscleText[bodyMuscles[index] ?? ''] ?? undefined}
              className="h-72"
              poster={(
                <div className="flex h-[85%] w-full items-center justify-center gap-1">
                  <PropArt
                    prop={{
                      kind: 'body',
                      color: bodyColor,
                      lit: isBodyMuscle(chosen.musculo) && chosen.musculo !== 'back' && chosen.musculo !== 'glutes'
                        ? chosen.musculo
                        : null,
                    }}
                    side="front"
                    className="h-full"
                    onPickMuscle={(muscle) => put('musculo', muscle)}
                  />
                  <PropArt
                    prop={{
                      kind: 'body',
                      color: bodyColor,
                      lit: chosen.musculo === 'back' || chosen.musculo === 'glutes' ? chosen.musculo : null,
                    }}
                    side="back"
                    className="h-full"
                    onPickMuscle={(muscle) => put('musculo', muscle)}
                  />
                </div>
              )}
            />
            <AtlasCredit className="px-4 pb-3" />
          </Card>
          <div className="space-y-3">
            <p className="text-xs font-medium text-muted">{say('Músculo')}</p>
            <Chips label={say('Músculo')} testId="filter-muscle" options={bodyMuscles.map((id) => ({ id, name: muscleText[id]! }))} value={chosen.musculo as BodyMuscle | null} onChange={(id) => put('musculo', id)} />
            <p className="text-xs font-medium text-muted">{say('Equipamento')}</p>
            <Chips label={say('Equipamento')} testId="filter-gear" options={Object.entries(gearText).map(([id, name]) => ({ id, name }))} value={chosen.equipamento} onChange={(id) => put('equipamento', id)} />
            <p className="text-xs font-medium text-muted">{say('Movimento')}</p>
            <Chips label={say('Movimento')} testId="filter-pattern" options={Object.entries(patternText).map(([id, name]) => ({ id, name }))} value={chosen.padrao} onChange={(id) => put('padrao', id)} />
            <p className="text-xs font-medium text-muted">{say('Nível')}</p>
            <Chips label={say('Nível')} testId="filter-level" options={Object.entries(levelText).map(([id, { name }]) => ({ id, name }))} value={chosen.nivel} onChange={(id) => put('nivel', id)} />
            {filters.some((key) => chosen[key] !== null) ? (
              <Button variant="ghost" size="sm" data-testid="filter-clear" onClick={() => setChosen({
                musculo: null, equipamento: null, padrao: null, nivel: null,
              })}>{say('Limpar filtros')}</Button>
            ) : null}
          </div>
        </aside>
        <section aria-label={say('Lista de exercícios')} className="space-y-3">
          <p className="text-sm text-muted" aria-live="polite" data-testid="exercise-count">{shown.length} {shown.length === 1 ? say('exercício') : say('exercícios')}</p>
          {catalog.isPending ? <Skeleton className="h-96 rounded-xl" /> : null}
          {catalog.isError ? (
            <LoadFailed testId="catalog-error" what={say('o catálogo')} onRetry={() => { void catalog.refetch(); }} />
          ) : null}
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visible.map((entry) => (
              <li key={entry.slug}>
                <Link to={`/treinos/exercicios/${entry.slug}`} data-testid={`exercise-${entry.slug}`} className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-primary">
                  <Card className="flex h-full flex-col gap-2 p-3 transition-colors hover:border-primary/40">
                    <Figure entry={entry} className="h-32 w-full" />
                    <p className="font-semibold">{entry.name}</p>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="outline">{muscleText[entry.primaryMuscle]}</Badge>
                      <Badge variant="outline">{gearText[entry.equipment] ?? entry.equipment}</Badge>
                      <Badge variant="outline">{levelText[entry.level].name}</Badge>
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
          {!all && shown.length > visible.length ? (
            <Button variant="outline" data-testid="show-all" onClick={() => setAll(true)}>{say('Ver todos os')} {shown.length}</Button>
          ) : null}
        </section>
      </div>
    </div>
  );
}
