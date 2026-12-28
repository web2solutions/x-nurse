import {
  useEffect, useState, type CSSProperties, type FormEvent, type ReactNode, type SyntheticEvent,
} from 'react';
import { ChevronDown } from 'lucide-react';
import type {
  ProfileInput, ProfileView, SettingsPatchInput, SettingsView, TargetView,
} from '@x-nurse/contracts';
import {
  Button, Field, Input, cn,
} from '@x-nurse/ui';
import { Choice } from '../../choice';
import { DayField } from '../../fields';
import { api } from '../../api';
import { formatDay, formatKg, formatNumber } from '../../format';
import { failureText } from './amounts';
import {
  macrosOf, movedTo, recordedText, settingsPatch, wholeGoal, type TargetDraft, type TargetField,
} from './assessment-data';
import {
  assessmentCopy, macroNames, missingNames, weightSources,
} from './copy';
import { Section, signed } from './evolution-parts';
import { GoalControl } from './goal-control';
import { useTargetPreview, type Writer } from './use-nutrition';
import { say, spokenTree } from '../../say';

type Computed = NonNullable<TargetView['target']>;

const barColor = { protein: 'bg-primary', carbohydrate: 'bg-accent', fat: 'bg-success' } as const;

const missingText = (missing: readonly string[]) => (
  `${say('Complete: ')}${missing.map((key) => missingNames[key] ?? key).join(', ')}.`
);

/** The browser cannot point at a refused field that is closed away, so its group opens. */
const openOnInvalid = (event: SyntheticEvent<HTMLDetailsElement>) => {
  // eslint-disable-next-line no-param-reassign
  event.currentTarget.open = true;
};

const more = 'cursor-pointer rounded font-medium text-primary-text underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus';

/** The target in force, by macronutrient. */
function Macros({ target, weightKg }: { target: Computed; weightKg: number }) {
  return (
    <ul className="space-y-2 text-sm">
      {macrosOf(target).map(({ macro, grams, share }) => (
        <li key={macro} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2">
          <span className={cn('size-2.5 rounded-full', barColor[macro])} aria-hidden />
          <span>
            {`${macroNames[macro]} `}
            <span className="font-medium tabular-nums">{`${formatNumber(grams)} g`}</span>
          </span>
          <span className="text-xs tabular-nums text-muted">{`${formatNumber(share * 100, 0)}% · ${formatNumber(grams / weightKg)} ${say('g/kg')}`}</span>
        </li>
      ))}
    </ul>
  );
}

/** The calculation line by line, for the goal on the screen (008/FR-005, FR-007). */
function Steps({ view, target }: { view: TargetView; target: Computed }) {
  const { settings } = view;
  const steps = [
    { label: say('Taxa basal, o gasto em repouso'), text: `${formatNumber(view.basalRate ?? 0)} kcal`, testId: 'nutrition-basal' },
    { label: say('Fator de atividade'), text: `× ${formatNumber(settings.factor, 2)}` },
    { label: say('Gasto estimado'), text: `${formatNumber(target.dayCalories - settings.adjustmentKcal, 0)} kcal` },
    { label: `${say('Ajuste')}: ${assessmentCopy.goals[settings.goal].name.toLowerCase()}`, text: `${signed(settings.adjustmentKcal, 0)} kcal` },
    { label: say('Energia do dia'), text: `${formatNumber(target.dayCalories, 0)} kcal` },
  ];
  return (
    <dl className="space-y-1.5 text-sm" data-testid="target-steps">
      {steps.map((step) => (
        <div key={step.label} className="flex items-baseline justify-between gap-3">
          <dt className="text-muted">{step.label}</dt>
          <dd className="tabular-nums" data-testid={step.testId}>{step.text}</dd>
        </div>
      ))}
    </dl>
  );
}

type Data = { sex: string; birthDay: string; height: string; activity: string; weight: string };

const recordedData = (profile: ProfileView): Data => ({
  sex: profile.biologicalSex ?? '',
  birthDay: profile.birthDay ?? '',
  height: profile.heightCm === null ? '' : String(profile.heightCm),
  activity: profile.activity ?? '',
  weight: '',
});

const inputs = [
  { field: 'sex', needs: 'biologicalSex' },
  { field: 'birthDay', needs: 'dateOfBirth' },
  { field: 'height', needs: 'height' },
  { field: 'weight', needs: 'weight' },
  { field: 'activity', needs: null },
] as const satisfies readonly { field: keyof Data; needs: string | null }[];

/** What is recorded, in a line, while the fields stay closed. */
function recordedLine(view: TargetView): string {
  const { profile, weightKg } = view;
  return [
    ...(profile.biologicalSex === null ? [] : [assessmentCopy.sexes[profile.biologicalSex]]),
    ...(profile.birthDay === null ? [] : [`${say('nascimento')} ${formatDay(profile.birthDay)}`]),
    ...(profile.heightCm === null ? [] : [`${formatNumber(profile.heightCm, 0)} cm`]),
    ...(weightKg === null ? [] : [formatKg(weightKg)]),
    ...(profile.activity === null ? [] : [assessmentCopy.levels[profile.activity].toLowerCase()]),
  ].join(' · ');
}

/**
 * What the target reads about the member. Only what is missing is asked, with its reason; the
 * rest stays one step away (029/FR-062, 014/AC-040.3).
 */
function MemberData({ view, run, busy }: { view: TargetView } & Writer) {
  const [draft, setDraft] = useState<Partial<Data>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const recorded = recordedData(view.profile);
  const data = { ...recorded, ...draft };
  const changed = (Object.keys(recorded) as (keyof Data)[])
    .some((field) => data[field] !== recorded[field]);
  const profileChanged = changed && (['sex', 'birthDay', 'height', 'activity'] as const)
    .some((field) => data[field] !== recorded[field]);
  const asked = inputs.filter(({ needs }) => needs !== null && view.missing.includes(needs));
  const others = inputs.filter((one) => !asked.includes(one));
  const why = (key: keyof typeof assessmentCopy.reasons) => (
    view.missing.includes(key) ? { hint: assessmentCopy.reasons[key] } : {}
  );
  const set = (field: keyof Data) => (event: { target: { value: string } }) => (
    setDraft({ ...draft, [field]: event.target.value })
  );
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const problem = await run(async (token) => {
      if (profileChanged) {
        await api.updateNutritionProfile(token, {
          biologicalSex: (data.sex || null) as ProfileInput['biologicalSex'],
          birthDay: data.birthDay || null,
          heightCm: data.height === '' ? null : Number(data.height),
          activity: (data.activity || null) as ProfileInput['activity'],
        });
      }
      if (data.weight !== '') {
        await api.logTrainingWeight(token, Number(data.weight));
      }
      return say('Dados salvos');
    });
    setFailure(problem);
    if (problem === null) {
      // What the member typed while it was saving stays.
      setDraft((now) => (now === draft ? {} : now));
    }
  };
  const fields: Record<keyof Data, ReactNode> = {
    sex: (
      <Field key="sex" label={say('Sexo biológico')} {...why('biologicalSex')}>
        {(id) => (
          <span className="relative block">
            <Choice id={id} data-testid="data-sex" value={data.sex} onChange={set('sex')}>
              <option value="">{say('Não informado')}</option>
              {Object.entries(assessmentCopy.sexes)
                .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Choice>
            <ChevronDown className="pointer-events-none absolute right-3 top-3 size-4 text-muted" aria-hidden />
          </span>
        )}
      </Field>
    ),
    birthDay: (
      <Field key="birthDay" label={say('Data de nascimento')} {...why('dateOfBirth')}>
        {(id) => <DayField id={id} data-testid="data-birth" value={data.birthDay} onChange={set('birthDay')} />}
      </Field>
    ),
    height: (
      <Field key="height" label={say('Altura (cm)')} {...why('height')}>
        {(id) => <Input id={id} type="number" inputMode="decimal" min="50" max="300" step="0.1" data-testid="data-height" value={data.height} onChange={set('height')} />}
      </Field>
    ),
    weight: (
      <Field key="weight" label={say('Peso de hoje (kg)')} {...why('weight')} {...(view.weightKg === null || view.weightDay === null ? {} : { hint: `${say('Último')}: ${formatKg(view.weightKg)} ${say('em')} ${formatDay(view.weightDay)}` })}>
        {(id) => <Input id={id} type="number" inputMode="decimal" min="1" max="700" step="0.1" data-testid="data-weight" placeholder={view.weightKg === null ? undefined : formatNumber(view.weightKg)} value={data.weight} onChange={set('weight')} />}
      </Field>
    ),
    activity: (
      <Field key="activity" label={say('Nível de atividade')} {...(view.settings.factorEdited ? { hint: say('O fator foi editado e não segue o nível.') } : {})}>
        {(id) => (
          <span className="relative block">
            <Choice id={id} data-testid="settings-activity" value={data.activity} onChange={set('activity')}>
              <option value="">{say('Não informado')}</option>
              {Object.entries(assessmentCopy.levels)
                .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Choice>
            <ChevronDown className="pointer-events-none absolute right-3 top-3 size-4 text-muted" aria-hidden />
          </span>
        )}
      </Field>
    ),
  };
  const line = recordedLine(view);
  return (
    <form onSubmit={(event) => { save(event).catch(() => undefined); }}>
      <Section title={asked.length === 0 ? say('Seus dados') : say('Falta para a sua meta')} testId="assessment-data" note={say('Os mesmos do seu perfil. Mudar aqui muda lá.')}>
        {asked.length === 0 ? null : (
          <>
            <p className="text-sm" data-testid="nutrition-missing">
              {missingText(view.missing)}
              {view.profile.biologicalSex === 'other' ? ` ${assessmentCopy.sexNeeded}` : ''}
            </p>
            <div className="grid gap-4 sm:grid-cols-2" data-testid="data-asked">
              {asked.map(({ field }) => fields[field])}
            </div>
          </>
        )}
        <details className="text-sm" data-testid="data-others" onInvalidCapture={openOnInvalid}>
          <summary className={more}>{line === '' ? say('Outros dados') : `${say('Mudar')}: ${line}`}</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {others.map(({ field }) => fields[field])}
          </div>
        </details>
        {failure === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
        {asked.length === 0 && !changed ? null : (
          <div className="flex justify-end">
            <Button type="submit" data-testid="data-save" disabled={busy || !changed}>{say('Salvar dados')}</Button>
          </div>
        )}
      </Section>
    </form>
  );
}

/** The recorded and the tried target, side by side (014/AC-040.2). */
function Comparison({ current, tried }: { current: Computed; tried: Computed }) {
  const rows = [
    {
      name: say('Energia'), unit: 'kcal', places: 0, from: current.dayCalories, to: tried.dayCalories,
    },
    {
      name: macroNames.protein, unit: 'g', places: 1, from: current.proteinGrams, to: tried.proteinGrams,
    },
    {
      name: macroNames.carbohydrate, unit: 'g', places: 1, from: current.carbohydrateGrams, to: tried.carbohydrateGrams,
    },
    {
      name: macroNames.fat, unit: 'g', places: 1, from: current.fatGrams, to: tried.fatGrams,
    },
  ];
  return (
    <table className="w-full text-sm tabular-nums" data-testid="target-comparison">
      <caption className="sr-only">{say('Meta atual e meta com a mudança')}</caption>
      <thead className="text-xs text-muted">
        <tr>
          <th scope="col" className="py-1 text-left font-medium"><span className="sr-only">{say('Item')}</span></th>
          <th scope="col" className="py-1 text-right font-medium">{say('Atual')}</th>
          <th scope="col" className="py-1 text-right font-medium text-foreground">{say('Nova')}</th>
          <th scope="col" className="py-1 text-right font-medium">{say('Diferença')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name} className="border-t border-border">
            <th scope="row" className="py-2 text-left font-normal">{`${row.name} (${row.unit})`}</th>
            <td className="py-2 text-right text-muted">{formatNumber(row.from, row.places)}</td>
            <td className="py-2 text-right font-semibold">{formatNumber(row.to, row.places)}</td>
            <td className="py-2 text-right">{signed(row.to - row.from, row.places)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type FineField = {
  field: TargetField;
  label: string;
  hint: string;
  testId: string;
  min: string;
  max: string;
  step: string;
  /** The ends of the slider; null when the goal control moves it. More can still be typed. */
  slide: readonly [number, number] | null;
};

const fine: readonly FineField[] = spokenTree([
  {
    field: 'adjustmentKcal', label: 'Energia a mais ou a menos (kcal)', hint: 'O mesmo valor do controle da meta, com o número exato.', testId: 'settings-adjustment', min: '-2000', max: '2000', step: '1', slide: null,
  },
  {
    field: 'proteinRatePerKg', label: 'Proteína (g por kg de peso)', hint: 'Quanto mais, menos sobra para o carboidrato.', testId: 'settings-protein-rate', min: '0.1', max: '10', step: '0.1', slide: [0.8, 3],
  },
  {
    field: 'fatPercent', label: 'Gordura (% da energia)', hint: 'O que sobra vai para o carboidrato.', testId: 'settings-fat-share', min: '0', max: '100', step: '0.1', slide: [15, 50],
  },
  {
    field: 'factor', label: 'Fator de atividade', hint: 'Vem do nível. Ao salvar outro número, ele deixa de seguir o nível.', testId: 'settings-factor', min: '0.01', max: '2.5', step: '0.01', slide: [1.2, 2],
  },
]);

/**
 * One fine value of the target. The slider and the field write the same value, and each one has
 * its own name, so both are read aloud and reached by the keyboard (NFR-001).
 */
function FineControl({ item, value, onChange }: {
  item: FineField; value: string; onChange: (value: string) => void;
}) {
  const [from, to] = item.slide ?? [0, 1];
  const at = Math.min(to, Math.max(from, Number(value) || 0));
  return (
    <Field label={item.label} hint={item.hint}>
      {(id) => (
        <span className="flex items-center gap-3">
          {item.slide === null ? null : <input
            type="range"
            aria-label={`${item.label}${say(', controle deslizante')}`}
            className="size-slider h-10 min-w-0 flex-1 cursor-pointer"
            data-testid={`${item.testId}-slide`}
            min={from}
            max={to}
            step={item.step}
            value={at}
            style={{ '--filled': `${((at - from) / (to - from)) * 100}%` } as CSSProperties}
            onChange={(event) => onChange(event.target.value)}
          />}
          <Input
            id={id}
            type="number"
            inputMode="decimal"
            className="w-20 text-right tabular-nums"
            min={item.min}
            max={item.max}
            step={item.step}
            data-testid={item.testId}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </span>
      )}
    </Field>
  );
}

/** The last value that stayed still for a moment, so typing does not ask at every key. */
function useSettled<T>(value: T, milliseconds = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), milliseconds);
    return () => clearTimeout(timer);
  }, [value, milliseconds]);
  return settled;
}

function TargetForm({ view, run, busy }: { view: TargetView } & Writer) {
  const [draft, setDraft] = useState<TargetDraft>({});
  const [failure, setFailure] = useState<string | null>(null);
  const patch = settingsPatch(draft, view.settings);
  const settled = useSettled(patch === null ? '' : JSON.stringify(patch));
  const preview = useTargetPreview(
    settled === '' ? null : JSON.parse(settled) as SettingsPatchInput,
  );
  const tried = patch === null ? undefined : preview.data;
  // What the screen computes from: the goal being tried once it was read, or else the stored one.
  const base = tried?.target ? tried : view;
  const shown: SettingsView = tried?.settings ?? view.settings;
  const expenditure = base.target === null
    ? null : base.target.dayCalories - base.settings.adjustmentKcal;
  const typed = Number(draft.adjustmentKcal ?? shown.adjustmentKcal);
  const change = Number.isInteger(typed) && Math.abs(typed) <= 2000
    ? typed : base.settings.adjustmentKcal;
  const clear = () => {
    setDraft({});
    setFailure(null);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (patch === null) {
      return;
    }
    const problem = await run(async (token) => {
      await api.updateNutritionSettings(token, patch);
      const before = wholeGoal(view.settings);
      return {
        text: say('Meta salva. Ela vale a partir de hoje.'),
        undo: async (bearer) => { await api.updateNutritionSettings(bearer, before); },
      };
    });
    setFailure(problem);
    if (problem === null) {
      // What the member typed while it was saving stays.
      setDraft((now) => (now === draft ? {} : now));
    }
  };
  return (
    <form onSubmit={(event) => { save(event).catch(() => undefined); }}>
      <Section title={view.target === null ? say('Ajustes da meta') : say('Sua meta')} testId="target-form" note={view.target === null ? say('Entram na conta quando os seus dados estiverem completos.') : say('Mexa e veja antes de salvar. Vale a partir de hoje: os dias anteriores não mudam.')}>
        {base.target === null || expenditure === null ? null : (
          <GoalControl
            basalRate={view.basalRate ?? 0}
            expenditure={expenditure}
            change={change}
            stored={view.settings}
            target={base.target}
            waiting={patch !== null && (preview.isFetching || tried === undefined)}
            onMove={(next) => setDraft(movedTo(draft, next, view.settings))}
          />
        )}
        <div aria-live="polite" className="space-y-3">
          {patch !== null && preview.isError ? <p role="alert" className="text-sm text-danger">{failureText(preview.error)}</p> : null}
          {tried === undefined ? null : (
            <div className="space-y-3 rounded-lg bg-elevated p-4" data-testid="target-preview">
              {view.target === null || tried.target === null
                ? <p className="text-sm text-muted">{`${say('A nova meta aparece quando os seus dados estiverem completos. ')}${missingText(tried.missing)}`}</p>
                : <Comparison current={view.target} tried={tried.target} />}
              {tried.target?.inconsistent ? <p className="text-sm text-warning">{say('Proteína e gordura passam da energia do dia: o carboidrato fica em zero.')}</p> : null}
            </div>
          )}
        </div>
        {tried !== undefined || view.target === null ? null : (
          <div data-testid="nutrition-target">
            <div data-testid="nutrition-target-macros">
              <span className="sr-only">{`${say('Meta atual')}: ${formatNumber(view.target.dayCalories, 0)} ${say('kcal por dia')}`}</span>
              <Macros target={view.target} weightKg={view.weightKg ?? 1} />
            </div>
            {view.target.inconsistent ? (
              <p className="mt-3 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning" data-testid="nutrition-inconsistent">
                {say('Proteína e gordura já passam da energia do dia, e o carboidrato ficou em zero. Reduza uma delas.')}
              </p>
            ) : null}
          </div>
        )}
        {failure === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
        {patch === null ? null : (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" data-testid="target-discard" onClick={clear}>{say('Descartar')}</Button>
            <Button type="submit" data-testid="target-save" disabled={busy}>{say('Salvar meta')}</Button>
          </div>
        )}
        <details className="border-t border-border pt-4 text-sm" data-testid="target-fine" onInvalidCapture={openOnInvalid}>
          <summary className={more}>{say('Ajuste fino e a conta, linha por linha')}</summary>
          <div className="mt-4 space-y-6">
            {base.target === null ? null : <Steps view={base} target={base.target} />}
            {view.weightDay === null || view.weightSource === null ? null : (
              <p className="text-xs text-muted" data-testid="nutrition-weight-source">
                {`${say('Peso de')} ${formatDay(view.weightDay)}: ${formatKg(view.weightKg ?? 0)}, ${say('registrado em')} ${weightSources[view.weightSource]}.`}
              </p>
            )}
            <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
              {fine.map((item) => (
                <FineControl
                  key={item.field}
                  item={item}
                  value={draft[item.field] ?? recordedText(shown, item.field)}
                  onChange={(value) => setDraft({ ...draft, [item.field]: value })}
                />
              ))}
            </div>
          </div>
        </details>
      </Section>
    </form>
  );
}

/** One control for the goal, and the data it reads (029/FR-060 to FR-062). */
export function TargetPart({ view, ...writer }: { view: TargetView } & Writer) {
  const data = <MemberData view={view} {...writer} />;
  const form = <TargetForm view={view} {...writer} />;
  return (
    <div className="space-y-4">
      {view.target === null ? data : form}
      {view.target === null ? form : data}
    </div>
  );
}
