import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import {
  Button, Tabs, ToastViewport, Toasts,
} from '@x-nurse/ui';
import { NutritionNav } from '../nutrition-hooks';
import { MeasuresPart } from './assessment-measures';
import { RecordPart } from './assessment-record';
import { TargetPart } from './assessment-target';
import { Notice } from './notice';
import { useRun, useTarget } from './use-nutrition';
import { say, spokenTree } from '../../say';

const parts = spokenTree([
  { id: 'meta', label: 'Meta' },
  { id: 'medidas', label: 'Medidas' },
  { id: 'ficha', label: 'Ficha' },
] as const);

type Part = (typeof parts)[number]['id'];

/** The member's data, target, measurements, and own words, in one place (014/FR-040). */
export function NutritionAssessmentPage() {
  const toasts = useMemo(() => new Toasts(), []);
  const writer = useRun(toasts);
  const target = useTarget();
  const [params, setParams] = useSearchParams();
  const part: Part = parts.find(({ id }) => id === params.get('parte'))?.id ?? 'meta';
  const body = () => {
    if (part === 'ficha') {
      return <RecordPart {...writer} />;
    }
    if (target.isError) {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          <p>{say('Não foi possível abrir a sua avaliação.')}</p>
          <Button size="sm" variant="outline" onClick={() => { target.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
        </div>
      );
    }
    if (target.data === undefined) {
      return <p role="status" className="text-sm text-muted">{say('Abrindo a avaliação…')}</p>;
    }
    return part === 'meta'
      ? <TargetPart view={target.data} {...writer} />
      : <MeasuresPart profile={target.data.profile} {...writer} />;
  };
  return (
    <div className="space-y-6 pb-10">
      <NutritionNav />
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{say('Avaliação')}</h1>
      <Tabs tabs={[...parts]} value={part} onChange={(id) => setParams(id === 'meta' ? {} : { parte: id }, { replace: true })} label={say('Avaliação')} />
      {body()}
      <Notice of={part === 'ficha' ? 'record' : 'own'} />
      <ToastViewport toasts={toasts} />
    </div>
  );
}
