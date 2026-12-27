'use client';

import type { ReactNode } from 'react';
import {
  GuideStepper, GuideText, MaterialsGrid, PreparationArt, PublishedRows, TechniqueWidget,
} from '@x-nurse/ui';
import {
  CitedSyringe, GuideModel, SyringeArt, StepWizard, usePreparation,
  VialArt, type WizardStepContent,
} from '@x-nurse/ui/guide';
import { useSiteSay } from './site-locale-provider';
import { HandlingStates } from './handling-states';
import { ReconstitutionCalc } from './reconstitution-calc';

type Scalar = string | number | null;

function CitedAmount({ dose, frequency }: { dose: string; frequency: string }) {
  const say = useSiteSay();

  return (
    <div>
      {dose ? <p className="font-mono text-3xl">{dose}</p> : (
        <p className="text-sm leading-relaxed">{say('O registro não traz uma quantidade usual citada.')}</p>
      )}
      {frequency ? <p className="mt-2 text-sm text-muted">{frequency}</p> : null}
      <p className="mt-3 text-sm leading-relaxed">{say('Não há volume de seringa para esta via.')}</p>
    </div>
  );
}

function DoseLabel(mcg: number): string {
  if (mcg >= 1000) return `${GuideModel.number(mcg / 1000)} mg`;
  return `${GuideModel.number(mcg)} mcg`;
}

function MixEquation() {
  const say = useSiteSay();

  const prep = usePreparation();
  if (!prep || !(prep.vialMg > 0) || !(prep.waterMl > 0)) return null;
  const conc = prep.vialMg / prep.waterMl;
  const drawn = prep.doseMcg > 0
    ? GuideModel.draw(prep.vialMg, prep.waterMl, prep.doseMcg)
    : null;
  const sheet = prep.publishedWaterMl;
  const sheetOk = sheet != null && GuideModel.waterChoices.some(
    (ml) => Math.abs(ml - sheet) < 1e-9,
  );
  const onSheet = sheetOk && sheet != null && Math.abs(sheet - prep.waterMl) < 1e-9;
  return (
    <div className="mb-4 grid gap-4 lg:grid-cols-2" data-testid="mix-equation">
      <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 rounded-2xl border border-primary/40 bg-primary/5 p-4 text-center">
        <div>
          <p className="font-mono text-lg font-semibold">{`${GuideModel.number(prep.vialMg, 0)} mg`}</p>
          <p className="text-xs text-muted">{say('pó no frasco')}</p>
        </div>
        <span aria-hidden>+</span>
        <div>
          <p className="font-mono text-lg font-semibold">{`${GuideModel.number(prep.waterMl)} mL`}</p>
          <input
            type="range"
            className="mt-1 w-full accent-primary"
            min={0.5}
            max={3}
            step={0.5}
            value={prep.waterMl}
            aria-label={say('Água bacteriostática em mL')}
            onChange={(event) => prep.setWaterMl(Number(event.target.value))}
          />
          {onSheet ? <p className="text-xs text-muted">{say('água bacteriostática')}</p> : null}
          {!onSheet && sheetOk && sheet != null ? (
            <button type="button" className="text-xs text-accent underline-offset-2 hover:underline" onClick={() => prep.setWaterMl(sheet)}>
              {`${say('voltar a')} ${GuideModel.number(sheet)} mL`}
            </button>
          ) : null}
        </div>
        <span aria-hidden>=</span>
        <div>
          <p className="font-mono text-lg font-semibold text-primary">{`${GuideModel.number(conc)} mg/mL`}</p>
          <p className="text-xs text-muted">{`${GuideModel.number(conc / 10)} ${say('mg a cada 10 unidades')}`}</p>
        </div>
      </div>
      {drawn && drawn.marks <= 100 ? (
        <div className="rounded-2xl border border-border p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            {say('Quanto puxar · seringa de 1 mL (U-100)')}
          </p>
          <div className="mt-3">
            <SyringeArt
              units={drawn.marks}
              capacity={100}
              label={`${DoseLabel(prep.doseMcg)}: ${GuideModel.number(drawn.marks, 1)} ${say('marcas')}`}
            />
          </div>
          {drawn.marks <= 10 ? (
            <p className="mt-2 text-xs text-muted">{say('Zoom nas primeiras 10 unidades.')}</p>
          ) : null}
          <p className="mt-2 text-sm">
            <span className="text-muted">{`${DoseLabel(prep.doseMcg)} · `}</span>
            <b className="tabular-nums">{`${GuideModel.number(drawn.marks, 1)} ${say('unidades')}`}</b>
            <span className="tabular-nums text-muted">{` = ${GuideModel.number(drawn.ml, 3)} mL`}</span>
          </p>
        </div>
      ) : null}
    </div>
  );
}

function OralAmounts({ doses }: { doses: string[] }) {
  const say = useSiteSay();

  return (
    <div className="rounded-2xl border border-border bg-card/60 p-4">
      <p className="text-xs font-medium text-muted">{say('Via oral')}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {doses.map((dose) => (
          <li key={dose} className="rounded-xl border border-border px-3 py-2 font-mono text-lg">{dose}</li>
        ))}
      </ul>
      <p className="mt-3 text-sm leading-relaxed">
        {say('Estas quantidades são da via oral e não entram na seringa.')}
      </p>
    </div>
  );
}

export function ApplicationWizard({
  caption,
  aside,
  sealed,
  mixed,
  temperature,
  storageNote,
  minDays,
  maxDays,
  why,
  materials,
  materialsText,
  preparation,
  reconstitution,
  technique,
  additional,
  route,
  injectable,
  allowMap,
  oralDoses,
  vials,
  waterMl,
  defaultDose,
  doseChoices,
  commonDose,
  frequency,
  syringe,
}: {
  caption: string;
  aside: string;
  sealed: string;
  mixed: string;
  temperature: string;
  storageNote: string;
  minDays: number | null;
  maxDays: number | null;
  why: string;
  materials: string[];
  materialsText: string;
  preparation: string;
  reconstitution: Record<string, Scalar>[];
  technique: string;
  additional: string;
  route: string;
  injectable: boolean;
  allowMap: boolean;
  oralDoses: string[];
  vials: number[];
  waterMl: number | null;
  defaultDose: number | null;
  doseChoices: number[];
  commonDose: string;
  frequency: string;
  syringe: Record<string, Scalar> | null;
}) {
  const say = useSiteSay();

  const art = injectable
    ? <PreparationArt />
    : <VialArt mixed={false} label={say('Frasco do registro')} className="h-36" />;
  let materialsBody: ReactNode = (
    <p className="text-sm leading-relaxed">{say('O registro não traz a lista de materiais.')}</p>
  );
  if (materials.length > 0) {
    materialsBody = <MaterialsGrid materials={materials} />;
  } else if (materialsText) {
    materialsBody = <GuideText content={materialsText} />;
  }
  let prepBody: ReactNode = (
    <p className="mt-4 text-sm leading-relaxed">{say('O registro não traz as etapas de preparo.')}</p>
  );
  if (preparation) {
    prepBody = (
      <div className="mt-4">
        <GuideStepper content={preparation} label={say('Etapas publicadas')} illustration={art} />
      </div>
    );
  }
  let techniqueBody: ReactNode = (
    <p className="text-sm leading-relaxed">{say('O registro não descreve a técnica de aplicação.')}</p>
  );
  if (technique && allowMap && oralDoses.length > 0) {
    techniqueBody = (
      <div id="tecnica" className="space-y-4">
        <OralAmounts doses={oralDoses} />
        <TechniqueWidget content={technique} additional={additional || undefined} />
      </div>
    );
  } else if (technique && allowMap) {
    techniqueBody = (
      <div id="tecnica">
        <TechniqueWidget content={technique} additional={additional || undefined} />
      </div>
    );
  } else if (technique) {
    techniqueBody = (
      <div id="tecnica">
        <p className="text-sm leading-relaxed">
          {route ? `Via descrita: ${route}.` : say('O registro não descreve uma via de injeção.')}
        </p>
        <div className="mt-4"><GuideText content={technique} /></div>
      </div>
    );
  }
  let doseFigure: ReactNode = <CitedAmount dose={commonDose} frequency={frequency} />;
  if (injectable && vials.length > 0) {
    doseFigure = (
      <div className="space-y-4">
        {oralDoses.length > 0 ? <OralAmounts doses={oralDoses} /> : null}
        <ReconstitutionCalc
          vialOptions={vials}
          defaultWaterMl={null}
          defaultDoseMcg={defaultDose}
          doseOptions={doseChoices}
          initial={null}
        />
      </div>
    );
  } else if (oralDoses.length > 0) {
    doseFigure = <OralAmounts doses={oralDoses} />;
  } else if (injectable) {
    doseFigure = (
      <p className="text-sm leading-relaxed">
        {say('O registro não traz a massa do frasco para calcular um volume.')}
      </p>
    );
  }
  const liveWater = waterMl != null && GuideModel.waterChoices.some(
    (ml) => Math.abs(ml - waterMl) < 1e-9,
  );
  const citedWater = waterMl != null && !liveWater
    ? `${say('O texto cita')} ${GuideModel.number(waterMl)} mL. ${say('A conta usa até 3 mL.')}`
    : '';
  const steps: [WizardStepContent, WizardStepContent, WizardStepContent, WizardStepContent] = [
    {
      key: 'aviso',
      title: say('Antes de começar'),
      body: (
        <HandlingStates
          caption={caption}
          aside={aside}
          sealed={sealed}
          mixed={mixed}
          temperature={temperature}
          note={storageNote}
          minDays={minDays}
          maxDays={maxDays}
          why={why}
        />
      ),
    },
    {
      key: 'preparo',
      title: 'Preparo',
      body: (
        <div>
          {injectable ? <MixEquation /> : null}
          {citedWater ? <p className="mb-3 text-xs text-muted">{citedWater}</p> : null}
          {materialsBody}
          {prepBody}
        </div>
      ),
    },
    { key: 'aplicacao', title: say('Aplicação'), body: techniqueBody },
    {
      key: 'dosagem',
      title: 'Dosagem',
      body: (
        <div id="calculo" className="space-y-5">
          <p className="text-sm leading-relaxed">
            {say('A dose que você informa não é uma prescrição.')}
          </p>
          {doseFigure}
          {injectable && reconstitution.length > 0 ? (
            <div data-pro="">
              <PublishedRows rows={reconstitution} title={say('Preparo descrito no catálogo')} />
            </div>
          ) : null}
          {injectable && syringe ? (
            <div data-pro=""><CitedSyringe syringe={syringe} /></div>
          ) : null}
        </div>
      ),
    },
  ];
  return <StepWizard label={say('Aplicação, preparo e dosagem')} steps={steps} />;
}
