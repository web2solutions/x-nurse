import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Input, PageHeader, Select,
} from '@x-nurse/ui';
import type { ProfileInput, SettingsPatchInput, SettingsView } from '@x-nurse/contracts';
import { api } from '../api';
import { NutritionNav, nutritionNotice, useToken } from './nutrition-hooks';

type NutritionGoal = SettingsView['goal'];

const goalLabels: Record<NutritionGoal, string> = {
  'lose-fat': 'Perder gordura',
  maintain: 'Manter',
  'gain-muscle': 'Ganhar músculo',
};

/** Stored enum to interface label (009/NFR-002, XNU-121): the API keeps male/female/other. */
const sexLabels: Record<NonNullable<ProfileInput['biologicalSex']>, string> = {
  male: 'Masculino',
  female: 'Feminino',
  other: 'Outro',
};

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
  const [goal, setGoal] = useState<NutritionGoal>('maintain');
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
          <CardContent className="flex flex-wrap items-center gap-3">
            <Input
              data-testid="settings-factor"
              aria-label="Fator de atividade"
              className="w-28"
              type="number"
              min="0"
              max="2.5"
              step="0.01"
              value={factor || String(view?.factor ?? '')}
              onChange={(event) => setFactor(event.target.value)}
            />
            <Button
              data-testid="settings-factor-save"
              disabled={patch.isPending || Number(factor || view?.factor) <= 0}
              onClick={() => patch.mutate({ factor: Number(factor || view?.factor) })}
            >
              Salvar fator
            </Button>
            {view?.factorEdited && <span className="text-sm text-subtle">editado manualmente</span>}
          </CardContent>
        </Card>
      </section>

      <section aria-label="Meta" className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>Meta</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Select
              data-testid="settings-goal"
              aria-label="Meta"
              value={goal}
              onChange={(event) => setGoal(event.target.value as NutritionGoal)}
            >
              {Object.entries(goalLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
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
          <CardContent className="grid gap-3 md:grid-cols-4">
            <Input
              data-testid="settings-adjustment"
              type="number"
              aria-label="Ajuste de calorias (kcal)"
              placeholder="Ajuste kcal"
              value={adjustment || String(view?.adjustmentKcal ?? '')}
              onChange={(event) => setAdjustment(event.target.value)}
            />
            <Input
              data-testid="settings-protein-rate"
              type="number"
              step="0.1"
              aria-label="Proteína por kg de peso (g/kg)"
              placeholder="Proteína por kg"
              value={proteinRate || String(view?.proteinRatePerKg ?? '')}
              onChange={(event) => setProteinRate(event.target.value)}
            />
            <Input
              data-testid="settings-fat-share"
              type="number"
              step="0.01"
              aria-label="Parte de gordura"
              placeholder="Parte de gordura"
              value={fatShare || String(view?.fatShare ?? '')}
              onChange={(event) => setFatShare(event.target.value)}
            />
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
          </CardContent>
        </Card>
      </section>

      <section aria-label="Perfil" className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>Perfil</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3 text-sm">
            <span>{`Sexo: ${profile.data?.biologicalSex ? sexLabels[profile.data.biologicalSex] : '—'}`}</span>
            <span>{`Altura: ${profile.data?.heightCm ?? '—'} cm`}</span>
            <Select
              data-testid="settings-activity"
              aria-label="Nível de atividade"
              value={profile.data?.activity ?? ''}
              onChange={(event) => changeActivity(
                event.target.value === ''
                  ? null
                  : event.target.value as ProfileInput['activity'],
              )}
            >
              <option value="">Atividade</option>
              <option value="sedentary">Sedentário</option>
              <option value="moderate">Moderado</option>
              <option value="active">Ativo</option>
              <option value="athlete">Atleta</option>
            </Select>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
