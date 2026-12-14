import {
  type ChangeEvent, type FormEvent, useCallback, useEffect, useState,
} from 'react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, Field, Input, PageHeader,
  Select, TBody, TD, TH, THead, TR, Table,
} from '@x-nurse/ui';
import {
  ApiFailure, type LabResult, labFileContentTypes, type Member,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';

const sourceLabels: Record<LabResult['source'], string> = {
  photo: 'Foto',
  pdf: 'PDF',
  typed: 'Digitado',
};

const refusals: Record<string, string> = {
  unit_not_allowed: 'Testosterona total aceita só ng/dL, ng/mL ou nmol/L.',
  file_too_large: 'O arquivo passa de 5 MB. Escolha um menor.',
  file_type: 'Tipo de arquivo não aceito para esta origem.',
  validation_failed: 'Revise os campos: origem sem arquivo, ou analito incompleto.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
  not_found: 'O exame não existe mais.',
};

const failure = (error: unknown) => (
  refusals[error instanceof ApiFailure ? error.code : ''] ?? 'Não foi possível concluir. Tente de novo.'
);

const localDate = (day: string) => day.split('-').reverse().join('/');

const readFile = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(new Error('read_failed'));
  reader.readAsDataURL(file);
});

type AnalyteRow = { analyte: string; value: string; unit: string };

const emptyRow = (): AnalyteRow => ({ analyte: '', value: '', unit: '' });

/** Editor of the analyte rows, shared by the add form and the edit dialog (012/FR-020). */
function AnalyteEditor({
  rows,
  onChange,
}: {
  rows: AnalyteRow[];
  onChange: (rows: AnalyteRow[]) => void;
}) {
  const setRow = (index: number, field: keyof AnalyteRow, value: string) => {
    onChange(rows.map((row, at) => (at === index ? { ...row, [field]: value } : row)));
  };
  return (
    <div className="space-y-2">
      {rows.map((row, index) => (
        // The row has no identity of its own; the position is the key.
        <div key={index} className="grid gap-2 sm:grid-cols-[1fr_7rem_7rem_auto]" data-testid="analyte-row">
          <Field label="Analito">
            {(id) => (
              <Input
                id={id}
                maxLength={80}
                required
                value={row.analyte}
                onChange={(event) => setRow(index, 'analyte', event.target.value)}
              />
            )}
          </Field>
          <Field label="Valor">
            {(id) => (
              <Input
                id={id}
                maxLength={40}
                required
                value={row.value}
                onChange={(event) => setRow(index, 'value', event.target.value)}
              />
            )}
          </Field>
          <Field label="Unidade">
            {(id) => (
              <Input
                id={id}
                maxLength={20}
                required
                value={row.unit}
                onChange={(event) => setRow(index, 'unit', event.target.value)}
              />
            )}
          </Field>
          <Button
            variant="ghost"
            size="sm"
            disabled={rows.length === 1}
            onClick={() => onChange(rows.filter((_, at) => at !== index))}
          >
            Tirar
          </Button>
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => onChange([...rows, emptyRow()])}>
        Adicionar analito
      </Button>
    </div>
  );
}

/** Lab results of one member, filed by hand (012/FR-020, FR-021). No course-of-action text. */
export function ExamsPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [members, setMembers] = useState<Member[]>([]);
  const [memberId, setMemberId] = useState('');
  const [results, setResults] = useState<LabResult[] | null>(null);
  const [source, setSource] = useState<'photo' | 'pdf' | 'typed'>('typed');
  const [rows, setRows] = useState<AnalyteRow[]>([emptyRow()]);
  const [detail, setDetail] = useState<LabResult | null>(null);
  const [editing, setEditing] = useState<AnalyteRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (member?: string) => {
    const view = await api.exams(token, member);
    setMemberId(view.memberId);
    setResults(view.results);
  }, [token]);

  useEffect(() => {
    let current = true;
    api.exams(token)
      .then((view) => {
        if (current) {
          setMemberId(view.memberId);
          setResults(view.results);
        }
      })
      .catch((problem: unknown) => { if (current) setError(failure(problem)); });
    api.members(token).then((people) => { if (current) setMembers(people); }).catch(() => {});
    return () => { current = false; };
  }, [token]);

  const pickMember = (event: ChangeEvent<HTMLSelectElement>) => {
    setError(null);
    load(event.target.value).catch((problem: unknown) => setError(failure(problem)));
  };

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    const values = rows.map((row) => ({
      analyte: row.analyte.trim(),
      value: row.value.trim(),
      unit: row.unit.trim(),
    }));
    setError(null);
    setNotice(null);
    const send = (payload: {
      contentType: (typeof labFileContentTypes)[number];
      dataBase64: string;
    } | null) => api.addExam(
      token,
      {
        memberId,
        collectedOn: String(data.get('collectedOn') ?? ''),
        source,
        values,
        file: payload,
      },
    );
    const done = async () => {
      form.reset();
      setRows([emptyRow()]);
      setNotice('Exame salvo.');
      await load(memberId || undefined);
    };
    const fail = (problem: unknown) => setError(failure(problem));
    if (source !== 'typed' && file instanceof File && file.size > 0) {
      readFile(file)
        .then((dataBase64) => send({
          contentType: file.type as (typeof labFileContentTypes)[number],
          dataBase64,
        }).then(done, fail))
        .catch(() => setError('Não foi possível ler o arquivo.'));
      return;
    }
    send(null).then(done, fail);
  };

  const saveEdit = (examId: string) => {
    if (!editing) {
      return;
    }
    setError(null);
    api.editExam(token, examId, {
      values: editing.map((row) => ({
        analyte: row.analyte.trim(),
        value: row.value.trim(),
        unit: row.unit.trim(),
      })),
    }).then(async (updated) => {
      setDetail(updated);
      setEditing(null);
      setNotice('Valores atualizados.');
      await load(memberId || undefined);
    }, (problem: unknown) => setError(failure(problem)));
  };

  const remove = (examId: string) => {
    setError(null);
    api.deleteExam(token, examId).then(async () => {
      setDetail(null);
      setNotice('Exame removido, com o arquivo dele.');
      await load(memberId || undefined);
    }, (problem: unknown) => setError(failure(problem)));
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Exames" description="Resultados de exames do grupo, guardados à mão." />
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p>
      ) : null}
      {members.length > 0 ? (
        <Field label="Membro">
          {(id) => (
            <Select id={id} value={memberId} onChange={pickMember}>
              {memberId === '' ? <option value="" disabled>Escolha</option> : null}
              {members.map((member) => (
                <option key={member.id} value={member.id}>{member.name}</option>
              ))}
            </Select>
          )}
        </Field>
      ) : null}
      <Card>
        <CardHeader><CardTitle>Resultados</CardTitle></CardHeader>
        <CardContent>
          {results !== null && results.length === 0 ? (
            <ListEmpty
              variant="busca"
              title="Nenhum exame guardado"
              description="Registre o primeiro resultado com o formulário abaixo."
              testId="exams-empty"
            />
          ) : null}
          <ul className="space-y-2">
            {(results ?? []).map((exam) => (
              <li
                key={exam.id}
                data-testid="exam-row"
                className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {localDate(exam.collectedOn)}
                    <Badge variant="secondary">{sourceLabels[exam.source]}</Badge>
                    <Badge variant="secondary">
                      {`${exam.values.length} ${exam.values.length === 1 ? 'analito' : 'analitos'}`}
                    </Badge>
                  </p>
                  <p className="text-sm text-muted">
                    {exam.values.map((entry) => `${entry.analyte} ${entry.value} ${entry.unit}`).join(' · ')}
                  </p>
                  <p className="text-xs text-muted">{exam.memberName}</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => { setDetail(exam); setEditing(null); }}>
                  Abrir
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Registrar exame</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={add} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Data de coleta">
                {(id) => <Input id={id} name="collectedOn" type="date" required />}
              </Field>
              <Field label="Origem">
                {(id) => (
                  <Select
                    id={id}
                    name="source"
                    value={source}
                    onChange={(event) => setSource(event.target.value as typeof source)}
                  >
                    <option value="typed">Digitado</option>
                    <option value="photo">Foto</option>
                    <option value="pdf">PDF</option>
                  </Select>
                )}
              </Field>
            </div>
            {source !== 'typed' ? (
              <Field label={source === 'pdf' ? 'Arquivo PDF (até 5 MB)' : 'Foto do exame (JPEG, PNG ou WebP, até 5 MB)'}>
                {(id) => (
                  <Input
                    id={id}
                    name="file"
                    type="file"
                    accept={source === 'pdf' ? 'application/pdf' : 'image/jpeg,image/png,image/webp'}
                    required
                  />
                )}
              </Field>
            ) : null}
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Analitos</legend>
              <AnalyteEditor rows={rows} onChange={setRows} />
            </fieldset>
            <Button type="submit">Salvar exame</Button>
          </form>
        </CardContent>
      </Card>
      {detail ? (
        <Dialog
          open
          onClose={() => { setDetail(null); setEditing(null); }}
          title={`Exame de ${localDate(detail.collectedOn)}`}
          description={`${detail.memberName} · ${sourceLabels[detail.source]}`}
        >
          <div className="space-y-4">
            {editing ? (
              <div className="space-y-3">
                <AnalyteEditor rows={editing} onChange={setEditing} />
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => saveEdit(detail.id)}>Salvar valores</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
                </div>
              </div>
            ) : (
              <>
                <Table>
                  <THead>
                    <TR>
                      <TH>Analito</TH>
                      <TH>Valor</TH>
                      <TH>Unidade</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {detail.values.map((entry) => (
                      <TR key={`${entry.analyte}-${entry.unit}`}>
                        <TD>{entry.analyte}</TD>
                        <TD>{entry.value}</TD>
                        <TD>{entry.unit}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
                {detail.file ? (
                  <p className="text-sm">
                    <a
                      href={detail.file.url}
                      download
                      className="text-primary underline underline-offset-4"
                      data-testid="exam-file"
                    >
                      Baixar o arquivo do exame
                    </a>
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setEditing(detail.values.map((v) => ({ ...v })))}>
                    Editar valores
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => remove(detail.id)}>
                    Excluir exame
                  </Button>
                </div>
              </>
            )}
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
