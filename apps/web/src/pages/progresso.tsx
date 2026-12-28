import {
  type FormEvent, useCallback, useEffect, useMemo, useState,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, Field, Input, PageHeader,
  buttonVariants,
} from '@x-nurse/ui';
import {
  ApiFailure, type Member, type PhotoAngle, photoContentTypes, type ProgressPhoto,
  type WeightRecord,
} from '@x-nurse/contracts';
import { DayField } from '../fields';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';
import { MeasureBars } from '../measure-bars';
import {
  bodyFatRow, formulaLabels, useToken,
} from './nutrition-hooks';
import { say, spoken } from '../say';
import { FormatLocale } from '../format';

const angleLabels: Record<PhotoAngle, string> = spoken({
  front: 'Frente',
  side: 'Lado',
  back: 'Costas',
});

const refusals: Record<string, string> = spoken({
  owner_only: 'Somente o dono do grupo vê os registros dos outros membros.',
  weight_missing: 'Salve o peso do dia antes de anexar a foto.',
  file_too_large: 'A foto passa de 5 MB. Escolha um arquivo menor.',
  file_type: 'A foto precisa ser JPEG, PNG ou WebP.',
  validation_failed: 'Revise os campos.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
  not_found: 'O registro não existe mais.',
});

const failure = (error: unknown) => (
  refusals[error instanceof ApiFailure ? error.code : ''] ?? say('Não foi possível concluir. Tente de novo.')
);

const localDate = (day: string) => day.split('-').reverse().join('/');

const kg = (value: number) => `${value.toLocaleString(FormatLocale.tag(), { maximumFractionDigits: 2 })} kg`;

type FlatPhoto = ProgressPhoto & { day: string };

const measureLabels: Record<string, string> = spoken({
  waistCm: 'Cintura',
  neckCm: 'Pescoço',
  hipCm: 'Quadril',
});

/** Measurements and body fat already stored for the account (011), shown under the 012
 * weight and photo module. Missing inputs stay named; nothing is filled in as zero. */
function NutritionProgress() {
  const token = useToken();
  const measurement = useQuery({
    queryKey: ['nutrition-measurement', token],
    queryFn: () => api.nutritionMeasurement(token),
  });
  const bodyFat = useQuery({
    queryKey: ['nutrition-body-fat', token],
    queryFn: () => api.nutritionBodyFat(token),
  });
  const measures = Object.entries(measurement.data?.values ?? {})
    .flatMap(([key, value]) => {
      const label = measureLabels[key];
      return label && value !== null
        ? [{
          key, label, value, text: `${value} cm`,
        }]
        : [];
    });
  const fats = (bodyFat.data ?? []).map((result) => ({
    key: result.formula,
    label: formulaLabels[result.formula] ?? result.formula,
    value: result.percent,
    text: bodyFatRow(result),
  }));
  return (
    <>
      {measures.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{`${say('Medidas de ')}${measurement.data?.localDay ?? ''}`}</CardTitle>
          </CardHeader>
          <CardContent>
            <MeasureBars caption={say('Circunferências')} items={measures} />
          </CardContent>
        </Card>
      ) : null}
      {fats.length > 0 ? (
        <Card>
          <CardHeader><CardTitle>{say('Gordura corporal')}</CardTitle></CardHeader>
          <CardContent>
            <MeasureBars caption={say('Percentual por fórmula')} items={fats} scale={100} />
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-subtle">
          {say('Nenhuma fórmula de gordura corporal tem os dados desta conta.')}
          {' '}
          <Link to="/nutricao/avaliacao?parte=medidas" className="underline">{say('Medidas')}</Link>
        </p>
      )}
    </>
  );
}

const readFile = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(new Error('read_failed'));
  reader.readAsDataURL(file);
});

/** The weight chart of FR-013: one point per record, oldest to newest. */
function WeightChart({ records }: { records: WeightRecord[] }) {
  const ordered = [...records].sort((a, b) => a.day.localeCompare(b.day));
  if (ordered.length < 2) {
    return <p className="text-sm text-muted">{say('Salve pesos em dias diferentes para ver o gráfico.')}</p>;
  }
  const weights = ordered.map((record) => record.weightKg);
  const min = Math.min(...weights);
  const max = Math.max(...weights);
  const span = max - min || 1;
  const width = 600;
  const height = 160;
  const pad = 28;
  const points = ordered.map((record, index) => {
    const x = pad + (index * (width - 2 * pad)) / (ordered.length - 1);
    const y = height - pad - ((record.weightKg - min) * (height - 2 * pad)) / span;
    return { x, y, record };
  });
  const line = points.map((point) => `${point.x},${point.y}`).join(' ');
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      role="img"
      aria-label={say('Gráfico de peso')}
      data-testid="weight-chart"
    >
      <text x={4} y={pad} className="fill-muted text-[10px]">{kg(max)}</text>
      <text x={4} y={height - pad + 4} className="fill-muted text-[10px]">{kg(min)}</text>
      <polyline points={line} fill="none" className="stroke-primary" strokeWidth={2} />
      {points.map((point) => (
        <g key={point.record.day}>
          <circle cx={point.x} cy={point.y} r={3.5} className="fill-primary" />
          <text
            x={point.x}
            y={height - 8}
            textAnchor="middle"
            className="fill-muted text-[9px]"
          >
            {localDate(point.record.day).slice(0, 5)}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Weight records and progress photos of one member (012/FR-010..FR-013). */
export function ProgressPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [members, setMembers] = useState<Member[]>([]);
  const [memberId, setMemberId] = useState<string>('');
  const [records, setRecords] = useState<WeightRecord[] | null>(null);
  const [photoDay, setPhotoDay] = useState<string | null>(null);
  const [weightDraft, setWeightDraft] = useState<{
    day: string; weight: string; note: string;
  } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (member?: string) => {
    const view = await api.progress(token, member);
    setMemberId(view.memberId);
    setRecords(view.records);
    setSelected([]);
  }, [token]);

  useEffect(() => {
    let current = true;
    api.progress(token)
      .then((view) => {
        if (current) {
          setMemberId(view.memberId);
          setRecords(view.records);
        }
      })
      .catch((problem: unknown) => { if (current) setError(failure(problem)); });
    api.members(token).then((people) => { if (current) setMembers(people); }).catch(() => {});
    return () => { current = false; };
  }, [token]);

  const photos = useMemo<FlatPhoto[]>(() => (records ?? []).flatMap((record) => (
    record.photos.map((photo) => ({ ...photo, day: record.day }))
  )), [records]);

  const chosen = photos.filter((photo) => selected.includes(photo.id));

  const pickMember = (event: { target: { value: string } }) => {
    setError(null);
    load(event.target.value).catch((problem: unknown) => setError(failure(problem)));
  };

  const saveWeight = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const day = String(data.get('day') ?? '');
    if (day === '') {
      return;
    }
    setError(null);
    setNotice(null);
    api.saveWeight(token, day, {
      memberId,
      weightKg: Number(data.get('weightKg') ?? 0),
      note: String(data.get('note') ?? '') || null,
    }).then(async () => {
      setNotice(say('Peso salvo.'));
      await load(memberId);
    }, (problem: unknown) => setError(failure(problem)));
  };

  const removeRecord = (day: string) => {
    setError(null);
    setNotice(null);
    api.deleteWeight(token, day, memberId).then(async () => {
      setNotice(say('Registro removido, com as fotos dele.'));
      await load(memberId);
    }, (problem: unknown) => setError(failure(problem)));
  };

  const addPhoto = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!photoDay) {
      return;
    }
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) {
      setError(say('Escolha o arquivo da foto.'));
      return;
    }
    setError(null);
    readFile(file)
      .then((dataBase64) => api.addProgressPhoto(token, photoDay, {
        memberId,
        angle: String(data.get('angle') ?? '') as PhotoAngle,
        note: String(data.get('note') ?? '') || null,
        file: {
          contentType: file.type as (typeof photoContentTypes)[number],
          dataBase64,
        },
      }))
      .then(async () => {
        setPhotoDay(null);
        setNotice(say('Foto anexada.'));
        await load(memberId);
      })
      .catch((problem: unknown) => setError(failure(problem)));
  };

  const removePhoto = (id: string) => {
    setError(null);
    api.deleteProgressPhoto(token, id).then(async () => {
      setNotice(say('Foto removida.'));
      await load(memberId);
    }, (problem: unknown) => setError(failure(problem)));
  };

  const toggle = (id: string) => {
    setError(null);
    if (selected.includes(id)) {
      setSelected(selected.filter((item) => item !== id));
      return;
    }
    if (selected.length >= 4) {
      setError(say('A comparação aceita de 2 a 4 fotos.'));
      return;
    }
    setSelected([...selected, id]);
  };

  const compare = () => {
    if (selected.length < 2 || selected.length > 4) {
      setError(say('Selecione de 2 a 4 fotos para comparar.'));
      return;
    }
    setError(null);
    setComparing(true);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={say('Progresso')}
        description={say('Peso e fotos de evolução de cada membro do grupo.')}
        actions={<Link to="/nutricao/evolucao" className={buttonVariants({ variant: 'outline' })}>{say('Ver no Resultado')}</Link>}
      />
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p>
      ) : null}
      {members.length > 0 ? (
        <Field label={say('Membro')}>
          {(id) => (
            <Choice id={id} value={memberId} onChange={pickMember}>
              {members.map((member) => (
                <option key={member.id} value={member.id}>{member.name}</option>
              ))}
            </Choice>
          )}
        </Field>
      ) : null}
      <Card>
        <CardHeader><CardTitle>{say('Peso')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {records !== null && records.length === 0 ? (
            <ListEmpty
              variant="treino"
              title={say('Nenhum registro ainda')}
              description={say('Salve o primeiro peso do membro para começar o acompanhamento.')}
              testId="progress-empty"
            />
          ) : null}
          {records !== null && records.length > 0 ? <WeightChart records={records} /> : null}
          <form key={weightDraft ? `${weightDraft.day}-${weightDraft.weight}` : 'new-weight'} onSubmit={saveWeight} className="grid gap-3 sm:grid-cols-4">
            <Field label={say('Dia')}>{(id) => <DayField id={id} name="day" defaultValue={weightDraft?.day ?? ''} required />}</Field>
            <Field label={say('Peso (kg)')}>
              {(id) => (
                <Input
                  id={id}
                  name="weightKg"
                  type="number"
                  step="any"
                  min="1"
                  max="700"
                  required
                  defaultValue={weightDraft?.weight ?? ''}
                />
              )}
            </Field>
            <Field label={say('Nota')}>{(id) => <Input id={id} name="note" maxLength={280} defaultValue={weightDraft?.note ?? ''} />}</Field>
            <div className="flex items-end"><Button type="submit">{say('Salvar peso')}</Button></div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>{say('Registros')}</CardTitle>
          <Button
            size="sm"
            variant="outline"
            disabled={selected.length < 2}
            onClick={compare}
            data-testid="compare-open"
          >
            {`${say('Comparar (')}${selected.length})`}
          </Button>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {[...(records ?? [])].sort((a, b) => b.day.localeCompare(a.day)).map((record) => (
              <li key={record.day} data-testid="record-row" className="rounded-lg border border-border p-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {localDate(record.day)} · {kg(record.weightKg)}
                      <Badge variant="secondary">
                        {`${record.photos.length} ${record.photos.length === 1 ? say('foto') : say('fotos')}`}
                      </Badge>
                    </p>
                    {record.note ? <p className="text-xs text-muted">{record.note}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`${say('Alterar peso de ')}${localDate(record.day)}`}
                      onClick={() => setWeightDraft({
                        day: record.day,
                        weight: String(record.weightKg),
                        note: record.note ?? '',
                      })}
                    >
                      {say('Alterar')}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`${say('Anexar foto em ')}${localDate(record.day)}`}
                      onClick={() => setPhotoDay(record.day)}
                    >
                      {say('Anexar foto')}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      aria-label={`${say('Excluir peso de ')}${localDate(record.day)}`}
                      onClick={() => removeRecord(record.day)}
                    >
                      {say('Excluir')}
                    </Button>
                  </div>
                </div>
                {record.photos.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-3">
                    {record.photos.map((photo) => (
                      <li key={photo.id} className="w-24">
                        <label className="block cursor-pointer">
                          <input
                            type="checkbox"
                            className="sr-only"
                            checked={selected.includes(photo.id)}
                            onChange={() => toggle(photo.id)}
                            aria-label={`${say('Comparar foto de ')}${localDate(record.day)} (${angleLabels[photo.angle]})`}
                          />
                          <img
                            src={photo.url}
                            alt={`${say('Foto de ')}${angleLabels[photo.angle]} ${say('em')} ${localDate(record.day)}`}
                            className={`aspect-square w-24 rounded-lg border object-cover ${
                              selected.includes(photo.id) ? 'border-primary ring-2 ring-primary' : 'border-border'
                            }`}
                          />
                          <span className="mt-1 block text-center text-xs text-muted">
                            {angleLabels[photo.angle]}
                          </span>
                        </label>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="mt-1 w-full"
                          aria-label={`${say('Remover foto ')}${angleLabels[photo.angle]} ${say('de')} ${localDate(record.day)}`}
                          onClick={() => removePhoto(photo.id)}
                        >
                          {say('Remover')}
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <NutritionProgress />
      {photoDay ? (
        <Dialog
          open
          onClose={() => setPhotoDay(null)}
          title={`${say('Foto de ')}${localDate(photoDay)}`}
          description={say('A foto se liga ao peso do dia; o peso salvo não muda.')}
        >
          <form onSubmit={addPhoto} className="space-y-3">
            <Field label={say('Ângulo')}>
              {(id) => (
                <Choice id={id} name="angle" required defaultValue="">
                  <option value="" disabled>{say('Escolha')}</option>
                  <option value="front">{say('Frente')}</option>
                  <option value="side">{say('Lado')}</option>
                  <option value="back">{say('Costas')}</option>
                </Choice>
              )}
            </Field>
            <Field label={say('Arquivo (JPEG, PNG ou WebP, até 5 MB)')}>
              {(id) => <Input id={id} name="file" type="file" accept="image/jpeg,image/png,image/webp" required />}
            </Field>
            <Field label={say('Nota')}>{(id) => <Input id={id} name="note" maxLength={280} />}</Field>
            <Button type="submit">{say('Anexar foto')}</Button>
          </form>
        </Dialog>
      ) : null}
      {comparing ? (
        <Dialog
          open
          onClose={() => setComparing(false)}
          title={say('Comparar fotos')}
          description={say('Lado a lado, com o dia e o ângulo de cada uma.')}
        >
          <div
            className="grid gap-3"
            style={{ gridTemplateColumns: `repeat(${chosen.length}${say(', minmax(0, 1fr))')}` }}
            data-testid="compare-grid"
          >
            {chosen.map((photo) => (
              <figure key={photo.id}>
                <img
                  src={photo.url}
                  alt={`${say('Foto de ')}${angleLabels[photo.angle]} ${say('em')} ${localDate(photo.day)}`}
                  className="w-full rounded-lg border border-border object-cover"
                />
                <figcaption className="mt-1 text-center text-xs text-muted">
                  {`${localDate(photo.day)} · ${angleLabels[photo.angle]}`}
                </figcaption>
              </figure>
            ))}
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
