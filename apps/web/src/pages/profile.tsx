import { type FormEvent, useEffect, useState } from 'react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Field, Input, MaskedInput, PageHeader, RichText,
} from '@x-nurse/ui';
import {
  ApiFailure, fieldSchema, propertyProblem, profileSchema, type Profile,
} from '@x-nurse/contracts';
import { Choice } from '../choice';
import { DayField } from '../fields';
import { api } from '../api';
import { useSession } from '../session';
import { say, spoken } from '../say';
import { FormatLocale } from '../format';

const fieldLabels: Record<string, string> = spoken({
  name: 'nome (1 a 80 caracteres)',
  contactEmail: 'e-mail de contato',
  mobilePhone: 'celular (até 30 caracteres)',
  weightKg: 'peso (acima de 0 e até 700 kg)',
  heightCm: 'altura (acima de 0 e até 300 cm)',
  dateOfBirth: 'data de nascimento (não pode ser futura)',
  goals: 'objetivos (até 500 caracteres)',
  healthNotes: 'observações de saúde (até 1000 caracteres)',
});

const failure = (error: unknown) => {
  if (error instanceof ApiFailure && error.code === 'validation_failed') {
    const named = error.fields.map((field) => fieldLabels[field]).filter(Boolean);
    return named.length > 0 ? `${say('Revise: ')}${named.join('; ')}.` : say('Revise os campos do perfil.');
  }
  if (error instanceof ApiFailure && error.code === 'unauthorized') return say('Sua sessão terminou. Entre de novo.');
  return say('Não foi possível concluir. Tente de novo.');
};

const decimal = { inputMode: 'decimal', pattern: '[0-9]+([.,][0-9]+)?', autoComplete: 'off' } as const;

/** A decimal typed with a comma or a point; empty is no value. */
const number = (data: FormData, name: string) => {
  const raw = String(data.get(name) ?? '').replace(',', '.').trim();
  return raw === '' ? null : Number(raw);
};

const text = (data: FormData, name: string) => String(data.get(name) ?? '');

/** Empty select or input is no value. */
const choice = <T extends string>(data: FormData, name: string) => (
  (text(data, name) || null) as T | null
);

/**
 * The signed-in member's own profile (XNU-98, 001/FR-002, AC-002.1, decision 0012). Weight,
 * height, sex, birth date, goals, and health notes are sealed by the API before they are stored.
 */
export function ProfilePage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [saved, setSaved] = useState<Profile | null>(null);
  const [goals, setGoals] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [consentEdited, setConsentEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api.profile(token).then((profile) => {
      if (current) {
        setSaved(profile);
        setGoals(profile.goals);
        setNotes(profile.healthNotes);
      }
    }, (problem: unknown) => { if (current) setError(failure(problem)); });
    return () => { current = false; };
  }, [token]);

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    setError(null);
    setNotice(null);
    const schema = fieldSchema(profileSchema);
    const emailProblem = propertyProblem(schema, 'contactEmail', text(data, 'contactEmail') || null);
    const phoneProblem = propertyProblem(schema, 'mobilePhone', text(data, 'mobilePhone') || null);
    const dayProblem = propertyProblem(schema, 'dateOfBirth', text(data, 'dateOfBirth') || null);
    const first = emailProblem ?? phoneProblem ?? dayProblem;
    if (first) {
      setError(first);
      return;
    }
    setSaving(true);
    api.saveProfile(token, {
      name: text(data, 'name'),
      contactEmail: text(data, 'contactEmail') || null,
      mobilePhone: text(data, 'mobilePhone') || null,
      weightKg: number(data, 'weightKg'),
      heightCm: number(data, 'heightCm'),
      biologicalSex: choice<NonNullable<Profile['biologicalSex']>>(data, 'biologicalSex'),
      dateOfBirth: text(data, 'dateOfBirth') || null,
      activityLevel: choice<NonNullable<Profile['activityLevel']>>(data, 'activityLevel'),
      trainingType: choice<NonNullable<Profile['trainingType']>>(data, 'trainingType'),
      goals,
      healthNotes: notes,
      // A failed response may hide a committed edit. Only an acknowledgement clears it.
      ...(consentEdited ? { lakeConsent: data.has('lakeConsent') } : {}),
    }).then((profile) => {
      setConsentEdited(false);
      setSaved(profile);
      setNotice(say('Perfil salvo.'));
    }, (problem: unknown) => setError(failure(problem))).finally(() => setSaving(false));
  };

  const shown = (value: number | null) => value?.toLocaleString(FormatLocale.tag()) ?? '';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={say('Meu perfil')} description={say('Seus dados pessoais e de saúde. Peso, altura, sexo, nascimento, objetivos e observações ficam cifrados.')} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}
      {saved ? (
        <form onSubmit={save} aria-busy={saving}>
          <fieldset disabled={saving} className="min-w-0 space-y-6">
            <Card>
              <CardHeader><CardTitle>{say('Contato')}</CardTitle></CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <Field label={say('Nome de exibição')}>{(id) => <Input id={id} name="name" maxLength={80} required defaultValue={saved.name} />}</Field>
                <Field label={say('E-mail de contato')}>{(id) => <MaskedInput mask="email" id={id} name="contactEmail" maxLength={254} defaultValue={saved.contactEmail ?? ''} />}</Field>
                <Field label={say('Celular')}>{(id) => <MaskedInput mask="tel" id={id} name="mobilePhone" maxLength={30} defaultValue={saved.mobilePhone ?? ''} />}</Field>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>{say('Saúde')}</CardTitle></CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <Field label={say('Peso (kg)')}>{(id) => <Input id={id} name="weightKg" {...decimal} defaultValue={shown(saved.weightKg)} />}</Field>
                <div id="altura">
                  <Field label={say('Altura (cm)')}>{(id) => <Input id={id} name="heightCm" {...decimal} defaultValue={shown(saved.heightCm)} />}</Field>
                </div>
                <div id="sexo-biologico">
                <Field label={say('Sexo biológico')}>{(id) => (
                  <Choice id={id} name="biologicalSex" defaultValue={saved.biologicalSex ?? ''}>
                    <option value="">{say('Escolha')}</option>
                    <option value="female">{say('Feminino')}</option>
                    <option value="male">{say('Masculino')}</option>
                    <option value="other">{say('Outro')}</option>
                  </Choice>
                )}
                </Field>
                </div>
                <div id="data-de-nascimento">
                  <Field label={say('Data de nascimento')}>{(id) => <DayField id={id} name="dateOfBirth" defaultValue={saved.dateOfBirth ?? ''} />}</Field>
                </div>
                <Field label={say('Nível de atividade')}>{(id) => (
                  <Choice id={id} name="activityLevel" defaultValue={saved.activityLevel ?? ''}>
                    <option value="">{say('Escolha')}</option>
                    <option value="sedentary">{say('Sedentário')}</option>
                    <option value="moderate">{say('Moderado')}</option>
                    <option value="active">{say('Ativo')}</option>
                    <option value="athlete">{say('Atleta')}</option>
                  </Choice>
                )}
                </Field>
                <Field label={say('Tipo de treino')}>{(id) => (
                  <Choice id={id} name="trainingType" defaultValue={saved.trainingType ?? ''}>
                    <option value="">{say('Escolha')}</option>
                    <option value="weight_training">{say('Musculação')}</option>
                    <option value="cardio">{say('Cardio')}</option>
                    <option value="mixed">{say('Misto')}</option>
                    <option value="none">{say('Nenhum')}</option>
                  </Choice>
                )}
                </Field>
                <div className="sm:col-span-2">
                  <Field label={say('Objetivos')} hint={`${goals.length}/500`}>{(id) => <RichText id={id} rows={3} value={goals} onChange={setGoals} />}</Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label={say('Observações de saúde')} hint={`${notes.length}/1000`}>{(id) => <RichText id={id} rows={4} value={notes} onChange={setNotes} />}</Field>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>{say('Privacidade e inteligência artificial')}</CardTitle></CardHeader>
              <CardContent>
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    name="lakeConsent"
                    defaultChecked={saved.lakeConsent ?? false}
                    onChange={() => setConsentEdited(true)}
                  />
                  <span>{say('Autorizo o uso dos meus dados de saúde para personalizar minhas respostas e de dados sem identificação para treinar modelos do X-Coach.')}</span>
                </label>
                <p className="mt-2 text-sm">{say('Opcional e independente do acesso do Coach. Para retirar a autorização e remover os dados do data lake, desmarque e salve o perfil.')}</p>
              </CardContent>
            </Card>
            <div className="flex justify-end"><Button type="submit">{say('Salvar perfil')}</Button></div>
          </fieldset>
        </form>
      ) : null}
    </div>
  );
}
