import { useEffect, useState } from 'react';
import {
  ArrowDown, ArrowUp, Check, CookingPot, PenLine, Plus, Save, Trash2, TriangleAlert,
} from 'lucide-react';
import { recipeReviewLimits as limits, type RecipeReviewDetailView } from '@x-nurse/contracts';
import {
  Button, cn, Input, Textarea,
} from '@x-nurse/ui';
import { FoodDrawing } from '@x-nurse/ui/dish';
import { api } from '../api';
import { useLanguage } from '../language';
import type { StepDraft } from './recipe-draft';
import { Block } from './recipe-view';

type Row = StepDraft & { key: number };

const good = ({ text, minutes }: StepDraft): boolean => {
  const { length } = text.trim();
  return length >= limits.step.least && length <= limits.step.most && (minutes === null || (
    Number.isInteger(minutes) && minutes >= limits.minutes.least && minutes <= limits.minutes.most
  ));
};

/** The foods that no step names yet, asked from the rule of the server (037/FR-026). */
function useUnnamed(token: string, id: string, texts: string) {
  const [unnamed, setUnnamed] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setUnnamed(null);
    setFailed(false);
    const wait = setTimeout(() => {
      api.adminCheckPreparation(token, id, JSON.parse(texts) as string[])
        .then((found) => { if (live) setUnnamed(found); })
        .catch(() => { if (live) setFailed(true); });
    }, 300);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [token, id, texts, attempt]);
  return { unnamed, failed, again: () => setAttempt((before) => before + 1) };
}

/** The steps, their minutes, and their order, edited where they are read (037/FR-025). */
export function PreparationEditor({
  recipe, token, steps, busy, onChange, onSave, onClose,
}: {
  recipe: RecipeReviewDetailView;
  token: string;
  steps: StepDraft[];
  busy: boolean;
  onChange: (steps: StepDraft[]) => void;
  onSave: (steps: StepDraft[], approve: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Row[]>(() => steps.map((step, key) => ({ ...step, key })));
  const [tried, setTried] = useState(false);
  const { unnamed, failed, again } = useUnnamed(
    token,
    recipe.id,
    JSON.stringify(rows.map(({ text }) => text)),
  );
  const plain = rows.map(({ text, minutes }) => ({ text: text.trim(), minutes }));
  const change = (next: Row[]) => {
    setRows(next);
    onChange(next.map(({ text, minutes }) => ({ text, minutes })));
  };
  const patch = (key: number, part: Partial<StepDraft>) => (
    change(rows.map((row) => (row.key === key ? { ...row, ...part } : row)))
  );
  const move = (index: number, by: number) => {
    const next = [...rows];
    const [row] = next.splice(index, 1);
    next.splice(index + by, 0, row!);
    change(next);
  };
  const valid = rows.length > 0 && plain.every(good);
  const same = JSON.stringify(plain) === JSON.stringify(recipe.content.steps);
  const save = (approve: boolean) => {
    setTried(true);
    if (valid) onSave(plain, approve);
  };
  return (
    <Block title={t('Editar preparo', 'Edit the preparation')} icon={<PenLine aria-hidden />} testId="preparation-editor">
      <ul className="mb-3 flex flex-wrap gap-1.5" aria-label={t('Alimentos citados', 'Foods named')}>
        {recipe.content.items.map(({ foodName }) => {
          const missing = unnamed?.includes(foodName) ?? false;
          return (
            <li
              key={foodName}
              className={cn(
                'flex items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-2.5 text-xs',
                missing ? 'border-danger/50 bg-danger/10' : 'border-border bg-elevated/60',
              )}
            >
              <FoodDrawing food={{ foodName, category: recipe.categories[foodName] ?? null }} className="size-6" />
              {foodName}
              {missing ? <TriangleAlert className="size-3.5 text-danger" aria-label={t('sem passo', 'without a step')} /> : null}
              {unnamed !== null && !missing ? <Check className="size-3.5 text-success" aria-label={t('citado', 'named')} /> : null}
            </li>
          );
        })}
      </ul>
      <p role="status" className="mb-3 text-sm" data-testid="unnamed-foods">
        {unnamed !== null && unnamed.length > 0
          ? t(`Nenhum passo cita: ${unnamed.join(', ')}.`, `No step names: ${unnamed.join(', ')}.`)
          : null}
        {failed ? t('Não foi possível conferir os alimentos. ', 'The foods could not be checked. ') : null}
        {failed ? (
          <Button variant="outline" size="sm" onClick={again}>
            {t('Conferir de novo', 'Check again')}
          </Button>
        ) : null}
      </p>
      <ol className="grid gap-3">
        {rows.map((row, index) => {
          const number = index + 1;
          const wrong = tried && !good(row);
          return (
            <li key={row.key} className="grid gap-2 rounded-lg bg-elevated/50 p-3 sm:grid-cols-[minmax(0,1fr)_auto]" data-testid="step-row">
              <div>
                <Textarea
                  aria-label={t(`Passo ${number}`, `Step ${number}`)}
                  value={row.text}
                  maxLength={limits.step.most}
                  aria-invalid={wrong || undefined}
                  className="min-h-16"
                  onChange={(event) => patch(row.key, { text: event.target.value })}
                />
                {wrong ? (
                  <p role="alert" className="mt-1 text-xs text-danger">
                    {t(
                      `Escreva de ${limits.step.least} a ${limits.step.most} letras, e minutos inteiros de 1 a 1440, ou nenhum.`,
                      `Write ${limits.step.least} to ${limits.step.most} characters, and whole minutes from 1 to 1440, or none.`,
                    )}
                  </p>
                ) : null}
              </div>
              <div className="flex items-start gap-1">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={limits.minutes.least}
                  max={limits.minutes.most}
                  step={1}
                  placeholder="min"
                  aria-label={t(`Minutos do passo ${number}`, `Minutes of step ${number}`)}
                  value={row.minutes ?? ''}
                  className="w-20"
                  onChange={({ target }) => patch(row.key, {
                    minutes: target.value === '' ? null : Number(target.value),
                  })}
                />
                <Button variant="ghost" size="icon" disabled={index === 0} aria-label={t(`Subir o passo ${number}`, `Move step ${number} up`)} onClick={() => move(index, -1)}><ArrowUp /></Button>
                <Button variant="ghost" size="icon" disabled={number === rows.length} aria-label={t(`Descer o passo ${number}`, `Move step ${number} down`)} onClick={() => move(index, 1)}><ArrowDown /></Button>
                <Button variant="ghost" size="icon" disabled={rows.length === 1} aria-label={t(`Tirar o passo ${number}`, `Remove step ${number}`)} onClick={() => change(rows.filter(({ key }) => key !== row.key))}><Trash2 /></Button>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2 lg:pr-12">
        <Button
          variant="outline"
          disabled={rows.length >= limits.steps.most}
          onClick={() => change([...rows, {
            text: '', minutes: null, key: Math.max(...rows.map(({ key }) => key)) + 1,
          }])}
        >
          <Plus />
          {t('Novo passo', 'New step')}
        </Button>
        <span className="flex-1" />
        <Button variant="ghost" onClick={onClose}>{t('Descartar', 'Discard')}</Button>
        <Button variant="secondary" disabled={busy || same} onClick={() => save(false)}>
          <Save />
          {t('Salvar para revisar', 'Save for review')}
        </Button>
        <Button disabled={busy || unnamed?.length !== 0} onClick={() => save(true)}>
          <Check />
          {t('Salvar e aprovar', 'Save and approve')}
        </Button>
      </div>
    </Block>
  );
}

export function PreparationSteps({ recipe, onEdit }: {
  recipe: RecipeReviewDetailView; onEdit: () => void;
}) {
  const { t } = useLanguage();
  return (
    <Block title={t('Preparo', 'Preparation')} icon={<CookingPot aria-hidden />} testId="recipe-steps">
      {recipe.writtenBy === null ? null : (
        <p className="mb-2 break-words text-xs text-muted">{t(`Escrito por ${recipe.writtenBy}`, `Written by ${recipe.writtenBy}`)}</p>
      )}
      <ol className="grid gap-2 text-sm">
        {recipe.content.steps.map(({ text, minutes }, index) => (
          <li key={`${index + 1}-${text}`} className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold" aria-hidden>{index + 1}</span>
            <span className="min-w-0 flex-1 break-words pt-0.5">{text}</span>
            {minutes === null ? null : <span className="shrink-0 pt-0.5 font-mono text-xs text-muted">{`${minutes} min`}</span>}
          </li>
        ))}
      </ol>
      <Button variant="outline" size="sm" className="mt-3" onClick={onEdit}>
        <PenLine />
        {t('Editar preparo', 'Edit the preparation')}
        <kbd className="ml-1 text-[10px] text-muted">E</kbd>
      </Button>
    </Block>
  );
}
