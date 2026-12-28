import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import {
  AlertTriangle, ArrowLeft, Lightbulb, ListOrdered,
} from 'lucide-react';
import {
  Badge, Card, PageHeader,
} from '@x-nurse/ui';
import {
  AtlasCredit, DomainStage, PropArt, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { api } from '../../api';
import { ListEmpty } from '../../empty';
import { Skeleton } from '../../skeletons';
import { useToken } from '../training-hooks';
import {
  Figure, TrainerNav, gearText, levelText, muscleText, nameKey, patternText, useCatalog, LoadFailed,
  measureOf, setText, useHashScroll,
} from './kit';
import { say } from '../../say';
import { FormatLocale } from '../../format';

const bodyColor = '#ff7a66';
const bodyMuscles = ['chest', 'back', 'shoulders', 'arms', 'core', 'glutes', 'legs'] as const;
type BodyMuscle = (typeof bodyMuscles)[number];
const asMuscles = (values: readonly string[]): BodyMuscle[] => (
  values.filter((value): value is BodyMuscle => bodyMuscles.some((muscle) => muscle === value))
);

/**
 * One exercise (016/FR-002, FR-011): the moving drawing, the body with the worked muscles lit,
 * the steps, tips, common mistakes, alternatives, and the member's own history of it.
 */
export function TrainingExerciseSheetPage() {
  const token = useToken();
  const { slug = '' } = useParams();
  const { catalog, bySlug } = useCatalog(token);
  const entry = bySlug(slug);
  const history = useQuery({ queryKey: ['training-history', token], queryFn: () => api.trainingHistory(token) });
  useHashScroll(Boolean(history.data));
  const spec = useMemo<SceneSpec | null>(() => {
    if (!entry) return null;
    const [primary] = asMuscles([entry.primaryMuscle]);
    return primary
      ? {
        kind: 'body', color: bodyColor, muscles: [primary], also: asMuscles(entry.secondaryMuscles),
      }
      : null;
  }, [entry]);

  if (catalog.isPending) return <Skeleton className="mx-auto h-96 max-w-5xl rounded-2xl" />;
  if (catalog.isError) {
    return <LoadFailed testId="catalog-error" what={say('o exercício')} onRetry={() => { void catalog.refetch(); }} />;
  }
  if (!entry) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <TrainerNav />
        <ListEmpty testId="exercise-missing" variant="treino" title={say('Exercício não encontrado')} description={say('Volte ao catálogo e escolha outro exercício.')} action={<Link to="/treinos/exercicios" className="text-primary-text underline">{say('Ver o catálogo')}</Link>} />
      </div>
    );
  }
  const mine = (history.data ?? [])
    .map((session) => ({
      localDay: session.localDay,
      sets: session.sets.filter((set) => set.kind !== 'warm-up' && nameKey(set.exerciseName) === nameKey(entry.name)),
    }))
    .filter((session) => session.sets.length > 0)
    .slice(0, 8);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <TrainerNav />
      <Link to="/treinos/exercicios" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"><ArrowLeft className="size-4" aria-hidden /> {say('Exercícios')}</Link>
      <PageHeader title={entry.name} description={entry.nameEn} />
      <div className="flex flex-wrap gap-1.5">
        <Badge>{muscleText[entry.primaryMuscle]}</Badge>
        {entry.secondaryMuscles.map((muscle) => <Badge key={muscle} variant="outline">{muscleText[muscle] ?? muscle}</Badge>)}
        <Badge variant="outline">{gearText[entry.equipment] ?? entry.equipment}</Badge>
        <Badge variant="outline">{patternText[entry.pattern]}</Badge>
        <Badge variant="outline">{levelText[entry.level].name}</Badge>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="flex items-center justify-center p-4" data-testid="sheet-figure">
          <Figure entry={entry} className="h-72 w-full" />
        </Card>
        <Card className="overflow-hidden p-0" data-testid="sheet-body" data-lit={entry.primaryMuscle} data-also={asMuscles(entry.secondaryMuscles).join(' ')}>
          {spec ? (
            <DomainStage
              spec={spec}
              label={`${say('Corpo em 3D com ')}${muscleText[entry.primaryMuscle]}${say(' em destaque')}`}
              selected={0}
              onPick={() => {}}
              className="h-72"
              poster={<PropArt prop={{
                kind: 'body', color: bodyColor, lit: spec.kind === 'body' ? spec.muscles[0] ?? null : null, also: asMuscles(entry.secondaryMuscles),
              }} className="h-[85%]" />}
            />
          ) : null}
          <p className="px-4 pb-3 text-xs text-muted">{say('Em destaque:')} {muscleText[entry.primaryMuscle]}{say('. Mais claro: músculos que ajudam.')}</p>
          <AtlasCredit className="px-4 pb-3" />
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-4">
          <h2 className="flex items-center gap-2 font-semibold"><ListOrdered className="size-4 text-primary" aria-hidden /> {say('Como fazer')}</h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm" data-testid="sheet-steps">
            {entry.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </Card>
        <Card className="p-4">
          <h2 className="flex items-center gap-2 font-semibold"><Lightbulb className="size-4 text-warning" aria-hidden /> {say('Dicas')}</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm">{entry.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
        </Card>
        <Card className="p-4">
          <h2 className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-danger" aria-hidden /> {say('Erros comuns')}</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm">{entry.mistakes.map((mistake) => <li key={mistake}>{mistake}</li>)}</ul>
        </Card>
      </div>
      <section aria-labelledby="alternatives-title" className="space-y-3">
        <h2 id="alternatives-title" className="text-lg font-semibold">{say('Alternativas')}</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="sheet-alternatives">
          {entry.alternatives.map((other) => {
            const alternative = bySlug(other);
            return alternative ? (
              <li key={other}>
                <Link to={`/treinos/exercicios/${other}`} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-primary">
                  <Card className="p-3 transition-colors hover:border-primary/40">
                    <Figure entry={alternative} className="h-20 w-full" still />
                    <p className="mt-1 text-sm font-medium">{alternative.name}</p>
                  </Card>
                </Link>
              </li>
            ) : null;
          })}
        </ul>
      </section>
      <section aria-labelledby="mine-title" id="historico" className="scroll-mt-20 space-y-3">
        <h2 id="mine-title" className="text-lg font-semibold">{say('O seu histórico')}</h2>
        {mine.length === 0 ? (
          <p className="text-sm text-muted" data-testid="sheet-history-empty">{say('Você ainda não registrou este exercício. As suas séries aparecem aqui depois do primeiro treino.')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border" data-testid="sheet-history">
            {mine.map((session) => (
              <li key={session.localDay} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
                <span className="w-24 text-muted">{new Date(`${session.localDay}T12:00:00Z`).toLocaleDateString(FormatLocale.tag(), { timeZone: 'UTC' })}</span>
                <span className="font-mono tabular-nums">{session.sets.map((set) => setText(set, measureOf(entry, entry.name))).join(' · ')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-muted">{say('Orientação geral de execução. Ajuste a carga ao seu nível; em caso de dúvida, procure um profissional de educação física.')}</p>
    </div>
  );
}
