import { useEffect, useState } from 'react';
import { CalendarX2, Check, OctagonAlert } from 'lucide-react';
import { recipeReviewLimits, type RecipeDecisionBody, type RecipeImpactView } from '@x-nurse/contracts';
import {
  Button, cn, Dialog, Field, Textarea,
} from '@x-nurse/ui';
import { api } from '../api';
import { useLanguage } from '../language';
import {
  amountText, dayLabel, labelOf, occasionLabels,
} from './recipe-text';

type Replacements = NonNullable<RecipeDecisionBody['replacements']>;
type Day = RecipeImpactView['days'][number];

const keyOf = ({ diet, dayKind }: Pick<Day, 'diet' | 'dayKind'>) => `${diet} ${dayKind}`;

function DayChoice({ day, chosen, onChoose }: {
  day: Day; chosen: string | null; onChoose: (id: string | null) => void;
}) {
  const { t, language } = useLanguage();
  const name = `${day.dietName} · ${dayLabel(day.dayKind, t)} · ${labelOf(occasionLabels, day.occasion, t)}`;
  const options = [
    { id: null, name: t('Deixar o dia em revisão', 'Leave the day in review'), calories: null },
    ...day.options,
  ];
  return (
    <fieldset className="rounded-lg border border-border p-3" data-testid="impact-day">
      <legend className="flex items-center gap-1.5 px-1 text-sm font-medium">
        <CalendarX2 className="size-4 text-warning" aria-hidden />
        {name}
      </legend>
      {day.options.length === 0 ? (
        <p className="mb-2 text-xs text-muted">{t('Nenhuma outra receita cabe neste dia.', 'No other recipe fits this day.')}</p>
      ) : null}
      <div className="grid max-h-56 gap-1.5 overflow-y-auto sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.id ?? 'none'}
            className={cn(
              'flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm focus-within:outline-2 focus-within:outline-primary',
              chosen === option.id ? 'border-primary bg-primary/10' : 'border-border hover:bg-elevated',
            )}
          >
            <input
              type="radio"
              name={keyOf(day)}
              className="sr-only"
              checked={chosen === option.id}
              onChange={() => onChoose(option.id)}
            />
            <Check className={cn('size-4 shrink-0 text-primary', chosen !== option.id && 'invisible')} aria-hidden />
            <span className="min-w-0 flex-1 break-words">{option.name}</span>
            {option.calories === null ? null : (
              <span className="shrink-0 font-mono text-xs text-muted">{`${amountText(option.calories, language)} kcal`}</span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Says what a refusal reaches before anything is saved (037/FR-010 to FR-012). */
export function RefusalDialog({
  token, recipe, note, noteError, busy, onNote, onCancel, onConfirm, onFailure,
}: {
  token: string;
  recipe: { id: string; name: string };
  note: string;
  noteError: string | null;
  busy: boolean;
  onNote: (note: string) => void;
  onCancel: () => void;
  onConfirm: (replacements: Replacements) => void;
  onFailure: (failure: unknown) => void;
}) {
  const { t } = useLanguage();
  const [impact, setImpact] = useState<RecipeImpactView | null>(null);
  const [chosen, setChosen] = useState<Record<string, string | null>>({});
  useEffect(() => {
    let live = true;
    api.adminRecipeImpact(token, recipe.id).then(
      (found) => { if (live) setImpact(found); },
      (failure: unknown) => { if (live) onFailure(failure); },
    );
    return () => { live = false; };
  }, [token, recipe.id, onFailure]);
  const empty = impact?.diets.filter(({ left }) => left === 0) ?? [];
  const confirm = () => onConfirm((impact?.days ?? []).flatMap((day) => {
    const recipeId = chosen[keyOf(day)] ?? null;
    return recipeId === null ? [] : [{ diet: day.diet, dayKind: day.dayKind, recipeId }];
  }));
  return (
    <Dialog
      open
      onClose={onCancel}
      title={t(`Recusar ${recipe.name}?`, `Refuse ${recipe.name}?`)}
      footer={(
        <>
          <Button variant="ghost" onClick={onCancel}>{t('Cancelar', 'Cancel')}</Button>
          <Button variant="destructive" disabled={busy || impact === null || empty.length > 0} onClick={confirm}>
            {t('Recusar', 'Refuse')}
          </Button>
        </>
      )}
    >
      <div className="grid gap-4">
        {impact === null ? <p role="status" className="text-sm text-muted">{t('Vendo onde ela aparece…', 'Looking for where it is used…')}</p> : null}
        {impact !== null && impact.diets.length === 0 ? (
          <p className="text-sm text-muted">{t('Membros já não veem esta receita.', 'Members do not see this recipe.')}</p>
        ) : null}
        {empty.length === 0 ? null : (
          <p role="alert" className="flex gap-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">
            <OctagonAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
            {t(
              `É a última receita publicada de ${empty.map(({ name }) => name).join(', ')}. Publique outra antes.`,
              `It is the last published recipe of ${empty.map(({ name }) => name).join(', ')}. Publish another one first.`,
            )}
          </p>
        )}
        {impact === null || impact.diets.length === 0 ? null : (
          <ul className="flex flex-wrap gap-2 text-sm" data-testid="impact-diets">
            {impact.diets.map(({ slug, name, left }) => (
              <li key={slug} className="rounded-lg bg-elevated px-3 py-1.5">
                {name}
                <span className="ml-2 font-mono font-semibold">{left}</span>
                <span className="ml-1 text-xs text-muted">{t('ficam', 'left')}</span>
              </li>
            ))}
          </ul>
        )}
        {impact?.days.map((day) => (
          <DayChoice
            key={keyOf(day)}
            day={day}
            chosen={chosen[keyOf(day)] ?? null}
            onChoose={(id) => setChosen((all) => ({ ...all, [keyOf(day)]: id }))}
          />
        ))}
        <Field label={t('Por que recusar?', 'Why refuse it?')} {...(noteError === null ? {} : { error: noteError })}>
          {(id) => (
            <Textarea
              id={id}
              value={note}
              maxLength={recipeReviewLimits.note.most}
              onChange={(event) => onNote(event.target.value)}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
