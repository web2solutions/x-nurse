import { useState } from 'react';
import type { MealSlot } from '@x-nurse/contracts';
import { ApiFailure } from '@x-nurse/contracts';
import {
  Button, Card, Field, Input,
} from '@x-nurse/ui';
import { api } from '../../api';
import { shiftDay } from '../nutrition/amounts';
import { mealNames } from '../nutrition/copy';
import { say } from '../../say';

const slots: readonly MealSlot[] = [
  'breakfast', 'morning-snack', 'lunch', 'afternoon-snack', 'dinner', 'supper',
];

/** Saves one planned meal for the patient when the grant includes plan (033/FR-009). */
export function GrantedPlanWrite({
  personId, token, today, onSaved,
}: {
  personId: string; token: string; today: string; onSaved: () => void;
}) {
  const localDay = shiftDay(today, 1);
  const [mealSlot, setMealSlot] = useState<MealSlot>('lunch');
  const [foodId, setFoodId] = useState('');
  const [grams, setGrams] = useState('100');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = () => {
    if (!foodId.trim()) {
      setFailure(say('Choose a food.'));
      return;
    }
    const amount = Number(grams);
    if (!Number.isFinite(amount) || amount <= 0) {
      setFailure(say('Enter a positive amount in grams.'));
      return;
    }
    setBusy(true);
    setFailure(null);
    api.writeGrantedPlan(token, personId, {
      localDay,
      mealSlot,
      items: [{ foodId: foodId.trim(), ownFoodId: null, grams: amount }],
    }).then(() => onSaved(), (error: unknown) => {
      setFailure(error instanceof ApiFailure && error.code === 'not_found'
        ? say('Could not save. The access may have ended or this part is not granted.')
        : say('Could not save the plan.'));
    }).finally(() => setBusy(false));
  };
  return (
    <Card className="space-y-3 p-4" data-testid="granted-plan-write">
      <h2 className="text-sm font-semibold">{say('Plan a meal')}</h2>
      <p className="text-sm text-muted">
        {say('The change is saved for')}
        {' '}
        <span className="tabular-nums font-medium">{localDay}</span>
        .
      </p>
      <Field label={say('Meal')}>
        {(id) => (
          <select
            id={id}
            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm"
            value={mealSlot}
            data-testid="professional-plan-meal"
            onChange={(event) => setMealSlot(event.target.value as MealSlot)}
          >
            {slots.map((slot) => (
              <option key={slot} value={slot}>{mealNames[slot]}</option>
            ))}
          </select>
        )}
      </Field>
      <Field label={say('Food id')} hint={say('Catalog food id from the invitation test or seed.')}>
        {(id) => (
          <Input
            id={id}
            value={foodId}
            data-testid="professional-plan-food-id"
            onChange={(event) => setFoodId(event.target.value)}
          />
        )}
      </Field>
      <Field label={say('Grams')}>
        {(id) => (
          <Input
            id={id}
            inputMode="decimal"
            value={grams}
            data-testid="professional-plan-grams"
            onChange={(event) => setGrams(event.target.value)}
          />
        )}
      </Field>
      {failure === null ? null : (
        <p role="alert" className="text-sm text-danger">{failure}</p>
      )}
      <Button
        type="button"
        data-testid="professional-plan-save"
        disabled={busy}
        onClick={save}
      >
        {say('Save plan')}
      </Button>
    </Card>
  );
}

/** Records weight for the patient when the grant includes body (033/FR-009). */
export function GrantedBodyWrite({
  personId, token, localDay, onSaved,
}: {
  personId: string; token: string; localDay: string; onSaved: () => void;
}) {
  const [weight, setWeight] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = () => {
    const weightKg = Number(weight.replace(',', '.'));
    if (!Number.isFinite(weightKg) || weightKg <= 0) {
      setFailure(say('Enter a positive weight in kilograms.'));
      return;
    }
    setBusy(true);
    setFailure(null);
    api.writeGrantedBody(token, personId, { localDay, weightKg })
      .then(() => onSaved(), (error: unknown) => {
        setFailure(error instanceof ApiFailure && error.code === 'not_found'
          ? say('Could not save. The access may have ended or this part is not granted.')
          : say('Could not save weight.'));
      }).finally(() => setBusy(false));
  };
  return (
    <Card className="space-y-3 p-4" data-testid="granted-body-write">
      <h2 className="text-sm font-semibold">{say('Record weight')}</h2>
      <Field label={say('Weight (kg)')}>
        {(id) => (
          <Input
            id={id}
            inputMode="decimal"
            value={weight}
            data-testid="professional-body-weight"
            onChange={(event) => setWeight(event.target.value)}
          />
        )}
      </Field>
      {failure === null ? null : (
        <p role="alert" className="text-sm text-danger">{failure}</p>
      )}
      <Button
        type="button"
        data-testid="professional-body-save"
        disabled={busy}
        onClick={save}
      >
        {say('Save weight')}
      </Button>
    </Card>
  );
}
