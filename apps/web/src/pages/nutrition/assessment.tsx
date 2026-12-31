import { useMemo } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import {
  Button, Tabs, ToastViewport, Toasts, activeNow,
} from '@x-nurse/ui';
import { NutritionNav } from '../nutrition-hooks';
import { MeasuresPart } from './assessment-measures';
import { RecordPart } from './assessment-record';
import { TargetPart } from './assessment-target';
import { Notice } from './notice';
import { partOf } from './shell';
import { useRun, useTarget } from './use-nutrition';
import { say, spokenTree } from '../../say';

const parts = spokenTree([
  { id: 'meta', label: 'Meta' },
  { id: 'ficha', label: 'Ficha' },
] as const);

type Part = (typeof parts)[number]['id'] | 'medidas';

/** The goal is one tab, and the measures are a page of Resultado (029/FR-002). */
function partFrom(asked: string | null): Part {
  return asked === 'medidas' ? asked : partOf(asked, parts.map(({ id }) => id), 'meta');
}

/** The member's data, target, measurements, and own words, in one place (014/FR-040). */
export function NutritionAssessmentPage() {
  const toasts = useMemo(() => new Toasts(activeNow), []);
  const writer = useRun(toasts);
  const target = useTarget();
  const [params, setParams] = useSearchParams();
  const part = partFrom(params.get('parte'));
  const body = () => {
    if (part === 'ficha') {
      return <RecordPart {...writer} />;
    }
    if (target.isError) {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          <p>{say('Não foi possível abrir os seus dados.')}</p>
          <Button size="sm" variant="outline" onClick={() => { target.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
        </div>
      );
    }
    if (target.data === undefined) {
      return <p role="status" className="text-sm text-muted">{say('Abrindo os seus dados…')}</p>;
    }
    return part === 'meta'
      ? <TargetPart view={target.data} {...writer} />
      : <MeasuresPart profile={target.data.profile} {...writer} />;
  };
  return (
    <div className="space-y-6 pb-10">
      <NutritionNav />
      {part === 'medidas' ? (
        <div className="space-y-2">
          <Link to="/nutricao/evolucao" className="inline-flex items-center gap-1 text-sm font-medium text-primary-text underline-offset-2 hover:underline">
            <ChevronLeft className="size-4" aria-hidden />
            {say('Resultado')}
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{say('Medidas')}</h1>
        </div>
      ) : (
        <>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{say('Minha meta')}</h1>
          <Tabs tabs={[...parts]} value={part} onChange={(id) => setParams(id === 'meta' ? {} : { parte: id }, { replace: true })} label={say('Minha meta')} />
        </>
      )}
      {body()}
      <Notice of={part === 'ficha' ? 'record' : 'own'} />
      <ToastViewport toasts={toasts} />
    </div>
  );
}
