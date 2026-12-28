import { useEffect, useRef, useState } from 'react';
import type { AssessmentInput, DayCheckIn, MealSlot } from '@x-nurse/contracts';
import { ApiFailure } from '@x-nurse/contracts';
import {
  Button, Card, Field, Input,
} from '@x-nurse/ui';
import { api } from '../../api';
import { shiftDay } from '../nutrition/amounts';
import { mealNames, routineCopy } from '../nutrition/copy';
import { assessmentNames } from './copy';
import { say } from '../../say';

const assessmentTopics = Object.keys(assessmentNames) as (keyof AssessmentInput)[];

const slots: readonly MealSlot[] = [
  'breakfast', 'morning-snack', 'lunch', 'afternoon-snack', 'dinner', 'supper',
];

/** Logs food on the patient's diary when the grant includes diary (033/FR-009). */
export function GrantedDiaryWrite({
  personId, token, localDay, onSaved,
}: {
  personId: string; token: string; localDay: string; onSaved: () => void;
}) {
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
    api.writeGrantedDiary(token, personId, {
      localDay,
      mealSlot,
      eatenAt: null,
      items: [{
        foodId: foodId.trim(), ownFoodId: null, quantity: amount, unit: 'g',
      }],
    }).then(() => onSaved(), (error: unknown) => {
      setFailure(error instanceof ApiFailure && error.code === 'not_found'
        ? say('Could not save. The access may have ended or this part is not granted.')
        : say('Could not log this meal.'));
    }).finally(() => setBusy(false));
  };
  return (
    <Card className="space-y-3 p-4" data-testid="granted-diary-write">
      <h2 className="text-sm font-semibold">{say('Log a meal')}</h2>
      <Field label={say('Meal')}>
        {(id) => (
          <select
            id={id}
            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm"
            value={mealSlot}
            data-testid="professional-diary-meal"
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
            data-testid="professional-diary-food-id"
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
            data-testid="professional-diary-grams"
            onChange={(event) => setGrams(event.target.value)}
          />
        )}
      </Field>
      {failure === null ? null : (
        <p role="alert" className="text-sm text-danger">{failure}</p>
      )}
      <Button
        type="button"
        data-testid="professional-diary-save"
        disabled={busy}
        onClick={save}
      >
        {say('Log meal')}
      </Button>
    </Card>
  );
}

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

const blankCheckIn = (localDay: string): DayCheckIn => ({
  localDay, hunger: null, energy: null, digestion: null, sleepHours: null, note: '',
});

const checkInFrom = (localDay: string, existing?: DayCheckIn | null): DayCheckIn => (
  existing?.localDay === localDay
    ? { ...blankCheckIn(localDay), ...existing, localDay }
    : blankCheckIn(localDay)
);

const assessmentFrom = (existing: AssessmentInput | null | undefined): AssessmentInput => ({
  history: existing?.history ?? '',
  allergies: existing?.allergies ?? '',
  restrictions: existing?.restrictions ?? '',
  routine: existing?.routine ?? '',
  reason: existing?.reason ?? '',
});

/** Records a daily check-in when the grant includes record (033/FR-009). */
export function GrantedRecordWrite({
  personId, token, localDay, initial, onSaved,
}: {
  personId: string; token: string; localDay: string; initial?: DayCheckIn | null;
  onSaved: () => void;
}) {
  const [record, setRecord] = useState(() => checkInFrom(localDay, initial));
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const edited = useRef(false);
  const initialStamp = initial === null || initial === undefined
    ? ''
    : [
      initial.localDay,
      initial.hunger,
      initial.energy,
      initial.digestion,
      initial.sleepHours,
      initial.note,
    ].join('\u001f');
  useEffect(() => {
    edited.current = false;
  }, [localDay]);
  useEffect(() => {
    if (!edited.current) {
      setRecord(checkInFrom(localDay, initial));
    }
  }, [localDay, initialStamp]);
  const setScale = (key: 'hunger' | 'energy' | 'digestion', value: number) => {
    edited.current = true;
    setRecord((prev) => ({ ...prev, [key]: value }));
  };
  const save = () => {
    setBusy(true);
    setFailure(null);
    api.writeGrantedRecord(token, personId, record)
      .then(() => onSaved(), (error: unknown) => {
        setFailure(error instanceof ApiFailure && error.code === 'not_found'
          ? say('Could not save. The access may have ended or this part is not granted.')
          : say('Could not save the check-in.'));
      }).finally(() => setBusy(false));
  };
  return (
    <Card className="space-y-3 p-4" data-testid="granted-record-write">
      <h2 className="text-sm font-semibold">{say('Record check-in')}</h2>
      {(['hunger', 'energy', 'digestion'] as const).map((key) => (
        <Field key={key} label={routineCopy.scales[key].name}>
          {(id) => (
            <Input
              id={id}
              inputMode="numeric"
              min={1}
              max={5}
              data-testid={`professional-record-${key}`}
              value={record[key] ?? ''}
              onChange={(event) => {
                edited.current = true;
                const raw = event.target.value.trim();
                if (raw === '') {
                  setRecord((prev) => ({ ...prev, [key]: null }));
                  return;
                }
                const parsed = Number(raw);
                if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 5) {
                  setScale(key, parsed);
                }
              }}
            />
          )}
        </Field>
      ))}
      <Field label={say('Sleep (hours)')}>
        {(id) => (
          <Input
            id={id}
            inputMode="decimal"
            data-testid="professional-record-sleep"
            value={record.sleepHours ?? ''}
            onChange={(event) => {
              edited.current = true;
              const raw = event.target.value.trim();
              if (raw === '') {
                setRecord((prev) => ({ ...prev, sleepHours: null }));
                return;
              }
              const parsed = Number(raw.replace(',', '.'));
              setRecord((prev) => ({
                ...prev,
                sleepHours: Number.isFinite(parsed) ? parsed : null,
              }));
            }}
          />
        )}
      </Field>
      <Field label={say('Note')}>
        {(id) => (
          <Input
            id={id}
            data-testid="professional-record-note"
            value={record.note}
            onChange={(event) => {
              edited.current = true;
              setRecord((prev) => ({ ...prev, note: event.target.value }));
            }}
          />
        )}
      </Field>
      {failure === null ? null : (
        <p role="alert" className="text-sm text-danger">{failure}</p>
      )}
      <Button type="button" data-testid="professional-record-save" disabled={busy} onClick={save}>
        {say('Save check-in')}
      </Button>
    </Card>
  );
}

/** Updates assessment answers when the grant includes assessment (033/FR-009). */
export function GrantedAssessmentWrite({
  personId, token, initial, onSaved,
}: {
  personId: string; token: string; initial?: AssessmentInput | null;
  onSaved: () => void;
}) {
  const [answers, setAnswers] = useState<AssessmentInput>(() => assessmentFrom(initial));
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = () => {
    setBusy(true);
    setFailure(null);
    api.writeGrantedAssessment(token, personId, answers)
      .then(() => onSaved(), (error: unknown) => {
        setFailure(error instanceof ApiFailure && error.code === 'not_found'
          ? say('Could not save. The access may have ended or this part is not granted.')
          : say('Could not save the assessment.'));
      }).finally(() => setBusy(false));
  };
  return (
    <Card className="space-y-3 p-4" data-testid="granted-assessment-write">
      <h2 className="text-sm font-semibold">{say('Update assessment')}</h2>
      {assessmentTopics.map((topic) => (
        <Field key={topic} label={assessmentNames[topic]}>
          {(id) => (
            <textarea
              id={id}
              className="min-h-20 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm"
              data-testid={`professional-assessment-${topic}`}
              value={answers[topic]}
              onChange={(event) => setAnswers((prev) => ({ ...prev, [topic]: event.target.value }))}
            />
          )}
        </Field>
      ))}
      {failure === null ? null : (
        <p role="alert" className="text-sm text-danger">{failure}</p>
      )}
      <Button type="button" data-testid="professional-assessment-save" disabled={busy} onClick={save}>
        {say('Save assessment')}
      </Button>
    </Card>
  );
}
