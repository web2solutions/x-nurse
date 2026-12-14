import {
  type FormEvent, useEffect, useMemo, useState,
} from 'react';
import { useNavigate } from 'react-router';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Dialog, Field, Input, PageHeader, Select,
} from '@x-nurse/ui';
import { ApiFailure, type GroupSettings } from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';

const failure = (error: unknown) => {
  const code = error instanceof ApiFailure ? error.code : '';
  if (code === 'validation_failed') return 'Revise o nome (até 80 caracteres) e o fuso horário.';
  if (code === 'owner_only') return 'Somente o dono do grupo muda as configurações.';
  if (code === 'unauthorized') return 'Sua sessão terminou. Entre de novo.';
  return 'Não foi possível concluir. Tente de novo.';
};

/** The group's name, time zone, and confirmation mode (001/FR-003, decision 0010). */
export function SettingsPage() {
  const { state, signOut } = useSession();
  const navigate = useNavigate();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [saved, setSaved] = useState<GroupSettings | null>(null);
  const [mode, setMode] = useState<GroupSettings['confirmationMode']>('manual');
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    // A late answer of an earlier load must not overwrite what the person already chose.
    let current = true;
    api.groupSettings(token).then((settings) => {
      if (current) {
        setSaved(settings);
        setMode(settings.confirmationMode);
      }
    }, (problem: unknown) => { if (current) setError(failure(problem)); });
    return () => { current = false; };
  }, [token]);

  const zones = useMemo(() => {
    const known = Intl.supportedValuesOf('timeZone');
    return saved && !known.includes(saved.timeZone) ? [saved.timeZone, ...known] : known;
  }, [saved]);

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    setNotice(null);
    api.saveGroupSettings(token, {
      name: String(data.get('name') ?? ''),
      timeZone: String(data.get('timeZone') ?? ''),
      confirmationMode: mode,
    }).then((settings) => {
      setSaved(settings);
      setNotice('Configurações salvas.');
    }, (problem: unknown) => setError(failure(problem)));
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Configurações" description="Nome, fuso horário e confirmação das doses do grupo." />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}
      {saved ? (
        <Card>
          <CardHeader><CardTitle>Grupo</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={save} className="space-y-5">
              <Field label="Nome do grupo">{(id) => <Input id={id} name="name" maxLength={80} defaultValue={saved.name} />}</Field>
              <Field label="Fuso horário" hint="O dia da agenda e as validades seguem este fuso.">{(id) => (
                <Select id={id} name="timeZone" defaultValue={saved.timeZone} required>
                  {zones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
                </Select>
              )}
              </Field>
              <fieldset className="space-y-3">
                <legend className="text-sm font-medium">Confirmação das doses</legend>
                <label className="flex gap-3 rounded-lg border border-border p-3 text-sm">
                  <input type="radio" name="mode" value="manual" checked={mode === 'manual'} onChange={() => setMode('manual')} className="mt-0.5 size-4" />
                  <span><span className="font-medium">Manual</span><span className="block text-subtle">Nada é registrado como feito sem você confirmar.</span></span>
                </label>
                <label className="flex gap-3 rounded-lg border border-border p-3 text-sm">
                  <input type="radio" name="mode" value="assume" checked={mode === 'assume'} onChange={() => setMode('assume')} className="mt-0.5 size-4" />
                  <span><span className="font-medium">Assumir como feita</span><span className="block text-subtle">No fim do dia, a dose pendente vira feita e baixa o estoque. Você pode desfazer.</span></span>
                </label>
                {mode === 'assume' && saved.confirmationMode === 'manual' ? (
                  <p className="rounded-lg border border-accent/30 bg-accent/10 p-3 text-sm">Ao salvar, as doses pendentes de dias anteriores serão assumidas como feitas na próxima vez que a agenda abrir.</p>
                ) : null}
              </fieldset>
              <div className="flex justify-end"><Button type="submit">Salvar configurações</Button></div>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>Encerrar a conta</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>
            Apaga a conta, o treino e a nutrição no servidor. Se outra conta
            permanecer no grupo, o grupo passa para a conta mais antiga. Se esta
            for a única, o grupo sai junto.
          </p>
          <Button type="button" variant="secondary" onClick={() => setClosing(true)}>
            Encerrar conta
          </Button>
        </CardContent>
      </Card>
      <Dialog
        open={closing}
        onClose={() => setClosing(false)}
        title="Encerrar a conta"
        description="Apaga a conta, o treino e a nutrição no servidor. Se outra conta permanecer no grupo, o grupo passa para a conta mais antiga. Se esta for a única, o grupo sai junto."
      >
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setClosing(false)}>Voltar</Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              void api.closeAccount(token).then(async () => {
                await signOut();
                await navigate('/entrar');
              }, (problem: unknown) => setError(failure(problem)));
            }}
          >
            Apagar a conta
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
