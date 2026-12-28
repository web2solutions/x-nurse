import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavLink, useLocation } from 'react-router';
import { Minus, Plus } from 'lucide-react';
import type {
  CatalogEntryView, PlanAnswersInput, PlanSummaryView, RecordMomentView,
} from '@x-nurse/contracts';
import {
  Button, Card, Dialog, cn,
} from '@x-nurse/ui';
import { ExerciseFigure, type Equipment } from '@x-nurse/ui/exercise-figure';
import { api } from '../../api';
import { kg, useToken } from '../training-hooks';
import { say, spoken, spokenTree } from '../../say';
import { FormatLocale } from '../../format';

type PlanOrigin = PlanSummaryView['origin'];

/** Portuguese names for every value of the personal trainer (spec 016). */
export const goalText: Record<PlanAnswersInput['goal'], { name: string; line: string }> = spokenTree({
  hypertrophy: { name: 'Hipertrofia', line: 'Ganhar massa muscular com volume e boa execução.' },
  strength: { name: 'Força', line: 'Levantar mais nos grandes exercícios, com séries pesadas.' },
  'fat-loss': { name: 'Emagrecimento', line: 'Treino denso, descanso curto e um final de condicionamento.' },
  health: { name: 'Iniciante e saúde', line: 'Aprender os movimentos e criar o hábito de treinar.' },
  endurance: { name: 'Resistência muscular', line: 'Mais repetições e menos descanso para durar mais.' },
  athletic: { name: 'Condicionamento atlético', line: 'Força com explosão e fôlego para o esporte.' },
  mobility: { name: 'Mobilidade e postura', line: 'Amplitude, controle e uma postura mais leve.' },
});

export const equipmentText: Record<PlanAnswersInput['equipment'], { name: string; line: string }> = spokenTree({
  gym: { name: 'Academia completa', line: 'Barras, halteres, polias e máquinas.' },
  dumbbells: { name: 'Halteres', line: 'Um par de halteres e o peso do corpo.' },
  home: { name: 'Em casa', line: 'Só o peso do corpo, sem aparelhos.' },
  bands: { name: 'Elásticos', line: 'Faixas elásticas e o peso do corpo.' },
});

export const levelText: Record<PlanAnswersInput['level'], { name: string; line: string }> = spokenTree({
  beginner: { name: 'Iniciante', line: 'Treino há menos de seis meses.' },
  intermediate: { name: 'Intermediário', line: 'Treino com regularidade há mais de seis meses.' },
  advanced: { name: 'Avançado', line: 'Treino há anos e conheço bem a minha carga.' },
});

export const muscleText: Record<string, string> = spoken({
  chest: 'Peito',
  back: 'Costas',
  shoulders: 'Ombros',
  arms: 'Braços',
  core: 'Abdômen',
  glutes: 'Glúteos',
  legs: 'Pernas',
});

export const patternText: Record<CatalogEntryView['pattern'], string> = spoken({
  'horizontal-push': 'Empurrar à frente',
  'vertical-push': 'Empurrar para cima',
  'horizontal-pull': 'Puxar à frente',
  'vertical-pull': 'Puxar de cima',
  squat: 'Agachar',
  hinge: 'Dobrar o quadril',
  lunge: 'Avanço',
  isolation: 'Isolado',
  core: 'Abdômen',
  carry: 'Carregar',
  conditioning: 'Condicionamento',
  mobility: 'Mobilidade',
});

export const gearText: Record<string, string> = spoken({
  barbell: 'Barra',
  dumbbell: 'Halteres',
  kettlebell: 'Kettlebell',
  cable: 'Polia',
  band: 'Elástico',
  machine: 'Máquina',
  bodyweight: 'Peso do corpo',
  plate: 'Anilha',
});

const gear = (value: string): Equipment => (value in gearText ? value as Equipment : 'bodyweight');

/** The name the library keys an exercise by: trimmed, lower case, single spaces. */
export const nameKey = (name: string): string => name.trim().replace(/\s+/gu, ' ').toLocaleLowerCase('pt-BR');

/** The catalog, read once per sign-in and kept while the app is open. */
export function useCatalog(token: string) {
  const catalog = useQuery({
    queryKey: ['trainer-catalog', token],
    queryFn: () => api.trainerCatalog(token),
    staleTime: Infinity,
  });
  const entries = catalog.data ?? [];
  const bySlug = new Map(entries.map((entry) => [entry.slug, entry]));
  const byName = new Map(entries.map((entry) => [nameKey(entry.name), entry]));
  return {
    catalog,
    entries,
    bySlug: (slug: string) => bySlug.get(slug),
    byName: (name: string) => byName.get(nameKey(name)),
  };
}

/** The drawing of one catalog exercise; a name outside the catalog draws nothing. */
export function Figure({
  entry, className, still,
}: { entry: CatalogEntryView | undefined; className?: string; still?: boolean }) {
  if (!entry) return null;
  return (
    <ExerciseFigure
      movement={entry.movement}
      equipment={gear(entry.equipment)}
      load={entry.load}
      label={`${say('Ilustração de ')}${entry.name}`}
      still={still}
      className={cn('text-primary', className)}
    />
  );
}

/** A number changed only by taps: never an empty field (016/FR-009). */
export function Stepper({
  label, value, onChange, step = 1, min, max, format = String, testId, big = false,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min: number;
  max: number;
  format?: (value: number) => string;
  testId?: string;
  big?: boolean;
}) {
  const round = (next: number) => Math.round(next * 100) / 100;
  return (
    <div className="flex flex-col gap-1" role="group" aria-label={label}>
      <span className="text-xs text-muted">{label}</span>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`${say('Menos ')}${label.toLocaleLowerCase(FormatLocale.tag())}`}
          data-testid={testId ? `${testId}-down` : undefined}
          disabled={value - step < min - 1e-9}
          onClick={() => onChange(round(Math.max(min, value - step)))}
        >
          <Minus />
        </Button>
        {/* A live span, not <output>: its implicit status role would compete with the page's
            status messages. */}
        <span
          aria-live="polite"
          aria-atomic="true"
          data-testid={testId}
          className={cn(
            'min-w-14 text-center font-mono font-semibold tabular-nums',
            big ? 'text-2xl' : 'text-base',
          )}
        >
          {format(value)}
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`${say('Mais ')}${label.toLocaleLowerCase(FormatLocale.tag())}`}
          data-testid={testId ? `${testId}-up` : undefined}
          disabled={value + step > max + 1e-9}
          onClick={() => onChange(round(Math.min(max, value + step)))}
        >
          <Plus />
        </Button>
      </div>
    </div>
  );
}

/** One choice out of a few, as pressed buttons (016/FR-009). */
export function Chips<T extends string | number>({
  label, options, value, onChange, testId,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T | null;
  onChange: (id: T) => void;
  testId?: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <Button
          key={option.id}
          type="button"
          size="sm"
          variant={value === option.id ? 'default' : 'outline'}
          aria-pressed={value === option.id}
          data-testid={testId ? `${testId}-${option.id}` : undefined}
          onClick={() => onChange(option.id)}
        >
          {option.name}
        </Button>
      ))}
    </div>
  );
}

/** A catalog list to pick from by muscle or by typed search (016/FR-013). */
export function Picker({
  open, onClose, onPick,
}: { open: boolean; onClose: () => void; onPick: (entry: CatalogEntryView) => void }) {
  const token = useToken();
  const { entries } = useCatalog(token);
  const [muscle, setMuscle] = useState<string>('chest');
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase('pt-BR');
  const shown = entries.filter((entry) => (
    (needle === '' ? entry.primaryMuscle === muscle : true)
    && (needle === '' || entry.name.toLocaleLowerCase('pt-BR').includes(needle))
  ));
  return (
    <Dialog open={open} onClose={onClose} title={say('Escolher exercício')} description={say('Busque pelo nome ou toque no músculo e depois no exercício.')} side>
      <label className="mb-3 block text-sm font-medium" htmlFor="pick-search">{say('Buscar exercício')}</label>
      <input
        id="pick-search"
        data-testid="pick-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={say('Nome do exercício')}
        className="mb-3 h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm"
      />
      <Chips label={say('Músculo')} testId="pick-muscle" options={Object.entries(muscleText).map(([id, name]) => ({ id, name }))} value={muscle} onChange={setMuscle} />
      <ul className="mt-3 divide-y divide-border">
        {shown.map((entry) => (
          <li key={entry.slug}>
            <button type="button" data-testid={`pick-${entry.slug}`} className="flex w-full items-center gap-3 py-2 text-left hover:bg-elevated" onClick={() => { onPick(entry); onClose(); }}>
              <Figure entry={entry} className="h-12 w-12 shrink-0" still />
              <span className="font-medium">{entry.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

const sections = spokenTree([
  { to: '/treinos', name: 'Hoje', end: true },
  { to: '/treinos/plano', name: 'Plano', end: true },
  { to: '/treinos/planos', name: 'Meus planos', end: false },
  { to: '/treinos/exercicios', name: 'Exercícios', end: false },
  { to: '/treinos/evolucao', name: 'Evolução', end: false },
  { to: '/treinos/historico', name: 'Histórico', end: false },
  { to: '/treinos/social', name: 'Colegas', end: false },
  { to: '/treinos/ajustes', name: 'Ajustes', end: false },
] as const);

/** The inner menu of the training area. */
export function TrainerNav() {
  return (
    <nav aria-label={say('Seções de treino')} className="-mx-1 overflow-x-auto">
      <ul className="flex min-w-max gap-1 px-1">
        {sections.map((section) => (
          <li key={section.to}>
            <NavLink
              to={section.to}
              end={section.end}
              className={({ isActive }) => cn(
                'inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition-colors',
                isActive ? 'bg-primary text-primary-foreground' : 'text-muted hover:bg-elevated hover:text-foreground',
              )}
            >
              {section.name}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Scrolls to the element the address's hash names once the page has its data (016/FR-025), so a
 * widget can open a section such as `#historico` of another screen.
 */
export function useHashScroll(ready: boolean): void {
  const { hash } = useLocation();
  useEffect(() => {
    if (!ready || hash.length < 2) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' });
  }, [hash, ready]);
}

/** Seconds as the clock reads them: 90 is 1:30. */
export const clock = (seconds: number): string => (
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
);

export const reps = (low: number, high: number): string => (low === high ? `${low}` : `${low}–${high}`);

/**
 * A record as it reads (016/FR-024): a lift with external load shows its estimated 1RM, body
 * weight, assisted and band work show the best repetitions.
 */
export const recordText = (record: RecordMomentView): string => (
  record.measure === 'load'
    ? `${say('1RM estimado ')}${kg(record.estimateKg)}`
    : `${record.reps} ${record.reps === 1 ? say('repetição') : say('repetições')}`
);

/**
 * How a lift is measured (016/FR-024), the same rule as the server's: body weight, band and
 * assisted work grow in repetitions, everything else in load.
 */
export const measureOf = (entry: CatalogEntryView | undefined, name: string): 'load' | 'reps' => (
  /assistid/iu.test(name) || entry?.equipment === 'bodyweight' || entry?.equipment === 'band'
    ? 'reps'
    : 'load'
);

/** One set as it reads: "60 kg × 8", or "8 repetições" when it carries no load. */
export const setText = (set: { loadKg: number; reps: number }, measure: 'load' | 'reps'): string => (
  measure === 'reps' || set.loadKg === 0
    ? `${set.reps} rep.${set.loadKg > 0 ? ` (${kg(set.loadKg)})` : ''}`
    : `${kg(set.loadKg)} × ${set.reps}`
);

/** Short weekday names, Monday first, as ISO numbers them 1 to 7. */
export const weekdayText: Record<number, string> = spoken({
  1: 'seg', 2: 'ter', 3: 'qua', 4: 'qui', 5: 'sex', 6: 'sáb', 7: 'dom',
});

/** Where a plan came from (016/FR-020). */
export const originText: Record<PlanOrigin, string> = spoken({
  wizard: 'Assistente',
  team: 'Programa da equipe',
  own: 'Rotina própria',
});

/** A calendar day as "sex, 18/12". */
export const dayName = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString(FormatLocale.tag(), {
  weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC',
}).replace('.', '');

/** A read that failed, kept apart from the empty state (009/FR-008), with a retry. */
export function LoadFailed({ testId, what, onRetry }: {
  testId: string; what: string; onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      data-testid={testId}
      className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger"
    >
      <p>{`${say('Não foi possível carregar ')}${what}${say('. Verifique a conexão e tente de novo.')}`}</p>
      <Button size="sm" variant="outline" onClick={onRetry}>{say('Tentar de novo')}</Button>
    </div>
  );
}

/** One headline number with its label. */
export function Tile({
  icon, label, value, testId,
}: { icon: ReactNode; label: string; value: string; testId: string }) {
  return (
    <Card className="flex items-center gap-3 p-4" data-testid={testId}>
      <span className="text-primary" aria-hidden>{icon}</span>
      <div>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        <p className="text-xs text-muted">{label}</p>
      </div>
    </Card>
  );
}
