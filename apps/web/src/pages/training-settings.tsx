import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Trash2 } from 'lucide-react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, PageHeader,
} from '@x-nurse/ui';
import { api } from '../api';
import { kg, useToken } from './training-hooks';
import { Chips, Stepper, TrainerNav } from './training/kit';
import { say } from '../say';

const barOptions = [0, 10, 15, 20].map((id) => ({ id, name: id === 0 ? say('Sem barra') : kg(id) }));
const stepOptions = [1, 1.25, 2.5, 5].map((id) => ({ id, name: kg(id) }));

/** Training settings (007): bar and step, body-weight log, owner share, export, and erasure. */
export function TrainingSettingsPage() {
  const token = useToken();
  const queryClient = useQueryClient();
  const preferences = useQuery({
    queryKey: ['training-preferences', token],
    queryFn: () => api.trainingPreferences(token),
  });
  const share = useQuery({
    queryKey: ['training-share', token],
    queryFn: () => api.trainingShare(token),
  });
  const evolution = useQuery({
    queryKey: ['trainer-evolution', token, 52],
    queryFn: () => api.trainerEvolution(token, 52),
  });
  const [barKg, setBarKg] = useState<number | null>(null);
  const [loadStepKg, setLoadStepKg] = useState<number | null>(null);
  const [weightKg, setWeightKg] = useState<number | null>(null);
  const lastWeight = evolution.data?.bodyWeight.at(-1)?.weightKg ?? 70;
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (preferences.data) {
      setBarKg(preferences.data.barKg);
      setLoadStepKg(preferences.data.loadStepKg);
    }
  }, [preferences.data]);

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['training-preferences', token] });
    await queryClient.invalidateQueries({ queryKey: ['training-share', token] });
  };
  const savePreferences = useMutation({
    mutationFn: () => api.updateTrainingPreferences(token, {
      ...(barKg !== null ? { barKg } : {}),
      ...(loadStepKg !== null ? { loadStepKg } : {}),
    }),
    onSuccess: invalidate,
  });
  const saveWeight = useMutation({
    mutationFn: () => api.logTrainingWeight(token, weightKg ?? lastWeight),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['trainer-evolution', token] });
    },
  });
  const saveShare = useMutation({
    mutationFn: (shareWithOwner: boolean) => api.updateTrainingShare(token, shareWithOwner),
    onSuccess: invalidate,
  });
  const erase = useMutation({
    mutationFn: () => api.deleteTrainingData(token),
    onSuccess: async () => {
      setConfirmDelete(false);
      await queryClient.invalidateQueries();
    },
  });
  const download = async () => {
    const data = await api.exportTraining(token);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'treinos.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <TrainerNav />
      <PageHeader
        title={say('Ajustes de treino')}
        description={say('Barra, incremento, peso corporal e privacidade dos seus dados de treino.')}
      />

      <Card>
        <CardHeader><CardTitle>{say('Barra e incremento')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-3">
            <div className="space-y-1">
              <p className="text-sm font-medium">{say('Peso da barra')}</p>
              <Chips label={say('Peso da barra')} testId="bar-kg" options={barOptions} value={barKg} onChange={setBarKg} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium">{say('Incremento de carga')}</p>
              <Chips label={say('Incremento de carga')} testId="load-step" options={stepOptions} value={loadStepKg} onChange={setLoadStepKg} />
            </div>
          </div>
          <Button
            data-testid="save-preferences"
            disabled={savePreferences.isPending}
            onClick={() => savePreferences.mutate()}
          >
            {say('Salvar ajustes')}
          </Button>
          {savePreferences.isSuccess ? <p role="status" className="text-sm text-success">{say('Ajustes salvos.')}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{say('Peso corporal')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <Button variant="ghost" size="sm" data-testid="weight-kg-minus1" onClick={() => setWeightKg(Math.max(20, Math.round(((weightKg ?? lastWeight) - 1) * 10) / 10))}>−1</Button>
            <Stepper label={say('Peso de hoje')} value={weightKg ?? lastWeight} step={0.1} min={20} max={300} format={kg} onChange={setWeightKg} testId="weight-kg" big />
            <Button variant="ghost" size="sm" data-testid="weight-kg-plus1" onClick={() => setWeightKg(Math.min(300, Math.round(((weightKg ?? lastWeight) + 1) * 10) / 10))}>+1</Button>
          </div>
          <Button
            data-testid="save-weight"
            disabled={saveWeight.isPending}
            onClick={() => saveWeight.mutate()}
          >
            {say('Registrar peso')}
          </Button>
          {saveWeight.isSuccess ? <p role="status" className="text-sm text-success">{say('Peso registrado.')}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{say('Compartilhamento com o grupo')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-subtle">
            {say('Quando ativo, o responsável pelo grupo pode ver suas sessões de treino.')}
          </p>
          <Button
            variant="outline"
            data-testid="toggle-share"
            disabled={saveShare.isPending || !share.data}
            onClick={() => saveShare.mutate(!share.data?.shareWithOwner)}
          >
            {share.data?.shareWithOwner
              ? say('Deixar de compartilhar')
              : say('Compartilhar sessões')}
          </Button>
          <p className="text-sm" data-testid="share-state">
            {say('Estado atual:')} {share.data?.shareWithOwner ? 'ativo' : 'desativado'}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{say('Seus dados')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Button variant="outline" data-testid="export-training" onClick={() => { void download(); }}>
            <Download /> {say('Exportar treinos (JSON)')}
          </Button>
          {confirmDelete ? (
            <div className="space-y-2 rounded-lg border border-danger/40 p-3">
              <p className="text-sm">
                {say('Apagar rotinas, sessões, publicações e registros de peso? Esta ação não tem volta.')}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="destructive"
                  data-testid="confirm-delete-training"
                  disabled={erase.isPending}
                  onClick={() => erase.mutate()}
                >
                  <Trash2 /> {say('Apagar tudo')}
                </Button>
                <Button variant="ghost" onClick={() => setConfirmDelete(false)}>{say('Cancelar')}</Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" data-testid="delete-training" onClick={() => setConfirmDelete(true)}>
              <Trash2 /> {say('Apagar meus dados de treino')}
            </Button>
          )}
          {erase.isSuccess ? <p role="status" className="text-sm text-success">{say('Dados de treino apagados.')}</p> : null}
        </CardContent>
      </Card>

      {preferences.data ? (
        <p className="text-xs text-subtle">
          {say('Barra atual')} {kg(preferences.data.barKg)} {say('· incremento')} {kg(preferences.data.loadStepKg)}
        </p>
      ) : null}
    </div>
  );
}
