import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader, Select,
} from '@x-nurse/ui';
import type { ProfileInput, SettingsPatchInput, SettingsView } from '@x-nurse/contracts';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import { NutritionNav, nutritionNotice, useToken } from './nutrition-hooks';

type NutritionGoal = SettingsView['goal'];

const goalLabels: Record<NutritionGoal, string> = {
  'lose-fat': 'Perder gordura',
  maintain: 'Manter',
  'gain-muscle': 'Ganhar músculo',
};

const goalNotes: Record<NutritionGoal, string> = {
  'lose-fat': 'A meta diária fica abaixo da manutenção.',
  maintain: 'A meta diária fica perto do gasto estimado.',
  'gain-muscle': 'A meta diária fica acima da manutenção.',
};

/** Stored enum to interface label (009/NFR-002, XNU-121): the API keeps male/female/other. */
const sexLabels: Record<NonNullable<ProfileInput['biologicalSex']>, string> = {
  male: 'Masculino',
  female: 'Feminino',
  other: 'Outro',
};

/** Defaults from the activity factor (008/FR-006). Editing a number stops this follow. */
const factorPresets = [
  ['1.2', 'Sedentário'],
  ['1.55', 'Moderado'],
  ['1.725', 'Ativo'],
  ['1.9', 'Atleta'],
] as const;

/** The nutrition settings (008/FR-006, FR-007): the factor, the goal presets, and the
 * individual macro inputs. Each save sends only its own key. */
export function NutritionSettingsPage() {
  const token = useToken();
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ['nutrition-settings', token],
    queryFn: () => api.nutritionSettings(token),
  });
  const profile = useQuery({
    queryKey: ['nutrition-profile', token],
    queryFn: () => api.nutritionProfile(token),
  });
  const [factor, setFactor] = useState('');
  const [goalDraft, setGoalDraft] = useState<NutritionGoal | null>(null);
  const [adjustment, setAdjustment] = useState('');
  const [proteinRate, setProteinRate] = useState('');
  const [fatShare, setFatShare] = useState('');
  const patch = useMutation({
    mutationFn: (input: SettingsPatchInput) => api.updateNutritionSettings(token, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['nutrition-settings', token] });
      await queryClient.invalidateQueries({ queryKey: ['nutrition-target', token] });
    },
  });
  const saveProfile = useMutation({
    mutationFn: (input: ProfileInput) => api.updateNutritionProfile(token, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['nutrition-profile', token] });
      await queryClient.invalidateQueries({ queryKey: ['nutrition-settings', token] });
    },
  });
  const view = settings.data;
  const goal = goalDraft ?? view?.goal ?? 'maintain';
  const shownShare = Number(fatShare || view?.fatShare);
  const sharePercent = Number.isFinite(shownShare) ? shownShare * 100 : null;

  const changeActivity = (activity: ProfileInput['activity']) => {
    saveProfile.mutate({
      biologicalSex: profile.data?.biologicalSex ?? null,
      birthDay: profile.data?.birthDay ?? null,
      heightCm: profile.data?.heightCm ?? null,
      activity,
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        title="Ajustes de nutrição"
        description={`${nutritionNotice.label}. ${nutritionNotice.notice}`}
      />
      <NutritionNav />

      {patch.isError || saveProfile.isError ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          Não foi possível salvar o ajuste. Tente de novo.
        </p>
      ) : null}

      <section aria-label="Fator de atividade" className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>Fator de atividade</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-subtle">
              Multiplica a taxa basal. Cada nível começa com um número.
              Salvar outro número marca o fator como editado e ele deixa de seguir o nível.
            </p>
            <div className="flex flex-wrap gap-2">
              {factorPresets.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFactor(value)}
                  className="min-h-8 rounded-full border border-border px-2.5 text-xs font-medium transition hover:border-accent"
                >
                  {`${label} ${value.replace('.', ',')}`}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Fator" hint="Maior que 0 e no máximo 2,5.">
                {(id) => (
                  <Input
                    id={id}
                    data-testid="settings-factor"
                    className="w-28"
                    type="number"
                    min="0"
                    max="2.5"
                    step="0.01"
                    value={factor || String(view?.factor ?? '')}
                    onChange={(event) => setFactor(event.target.value)}
                  />
                )}
              </Field>
              <Button
                data-testid="settings-factor-save"
                disabled={patch.isPending || Number(factor || view?.factor) <= 0}
                onClick={() => patch.mutate({ factor: Number(factor || view?.factor) })}
              >
                Salvar fator
              </Button>
              {view?.factorEdited ? <span className="text-sm text-subtle">editado manualmente — não acompanha o nível</span> : null}
            </div>
          </CardContent>
        </Card>
      </section>

      <section aria-label="Meta" className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>Meta</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <Field label="Direção da meta" hint={goalNotes[goal]}>
              {(id) => (
                <Select
                  id={id}
                  data-testid="settings-goal"
                  value={goal}
                  onChange={(event) => setGoalDraft(event.target.value as NutritionGoal)}
                >
                  {Object.entries(goalLabels).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Button
              data-testid="settings-goal-save"
              disabled={patch.isPending}
              onClick={() => patch.mutate({ goal })}
            >
              Aplicar meta
            </Button>
            <span className="text-sm text-subtle" data-testid="settings-goal-current">
              {`Atual: ${goalLabels[view?.goal ?? 'maintain']}`}
            </span>
          </CardContent>
        </Card>
      </section>

      <section aria-label="Ajustes de macros" className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>Ajustes de macros</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Calorias a mais ou a menos (kcal)" hint="Negativo reduz a meta do dia. De −2000 a 2000. Fica gravado enquanto a meta não muda.">
                {(id) => (
                  <Input
                    id={id}
                    data-testid="settings-adjustment"
                    type="number"
                    value={adjustment || String(view?.adjustmentKcal ?? '')}
                    onChange={(event) => setAdjustment(event.target.value)}
                  />
                )}
              </Field>
              <Field label="Proteína por kg de peso (g/kg)" hint="Gramas de proteína para cada quilo do peso registrado no treino.">
                {(id) => (
                  <Input
                    id={id}
                    data-testid="settings-protein-rate"
                    type="number"
                    step="0.1"
                    value={proteinRate || String(view?.proteinRatePerKg ?? '')}
                    onChange={(event) => setProteinRate(event.target.value)}
                  />
                )}
              </Field>
              <Field label="Parte de gordura (0 a 1)" hint="Fração das calorias do dia. 0,25 é 25%. O que sobra, depois da proteína, vai para carboidrato.">
                {(id) => (
                  <Input
                    id={id}
                    data-testid="settings-fat-share"
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={fatShare || String(view?.fatShare ?? '')}
                    onChange={(event) => setFatShare(event.target.value)}
                  />
                )}
              </Field>
              <div className="flex items-end">
                <Button
                  data-testid="settings-macros-save"
                  disabled={patch.isPending}
                  onClick={() => patch.mutate({
                    adjustmentKcal: Number(adjustment || view?.adjustmentKcal),
                    proteinRatePerKg: Number(proteinRate || view?.proteinRatePerKg),
                    fatShare: Number(fatShare || view?.fatShare),
                  })}
                >
                  Salvar ajustes
                </Button>
              </div>
            </div>
            {sharePercent !== null ? (
              <MeasureBars
                caption="Parte de gordura neste ajuste"
                scale={100}
                items={[{
                  key: 'fat',
                  label: 'Gordura',
                  value: sharePercent,
                  text: `${sharePercent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`,
                }]}
              />
            ) : null}
          </CardContent>
        </Card>
      </section>

      <section aria-label="Perfil" className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>Perfil usado na conta</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-subtle">Sexo, altura e nascimento vêm do perfil. Trocar o nível grava na hora. O fator só muda junto se você ainda não o editou.</p>
            <p className="flex flex-wrap gap-3">
              <span>{`Sexo: ${profile.data?.biologicalSex ? sexLabels[profile.data.biologicalSex] : '—'}`}</span>
              <span>{`Altura: ${profile.data?.heightCm ?? '—'} cm`}</span>
            </p>
            <Field label="Nível de atividade">
              {(id) => (
                <Select
                  id={id}
                  data-testid="settings-activity"
                  value={profile.data?.activity ?? ''}
                  onChange={(event) => changeActivity(
                    event.target.value === ''
                      ? null
                      : event.target.value as ProfileInput['activity'],
                  )}
                >
                  <option value="">Sem nível</option>
                  <option value="sedentary">Sedentário</option>
                  <option value="moderate">Moderado</option>
                  <option value="active">Ativo</option>
                  <option value="athlete">Atleta</option>
                </Select>
              )}
            </Field>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
