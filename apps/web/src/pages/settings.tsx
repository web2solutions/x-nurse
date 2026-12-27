import {
  type FormEvent, useEffect, useMemo, useState,
} from 'react';
import { useNavigate } from 'react-router';
import {
  Plus, Trash2,
} from 'lucide-react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Dialog, Field, Input, PageHeader,
} from '@x-nurse/ui';
import {
  ApiFailure, type AccountSession, type GroupSettings, type RoutineWindow,
} from '@x-nurse/contracts';
import { TimeField } from '../fields';
import { Choice } from '../choice';
import { api } from '../api';
import { Password, PasswordStrengthMeter } from '../password';
import { useSession } from '../session';
import { GoogleSignIn } from '../google-sign-in';
import { ProfessionalRequestCard } from './professional/request';

import { FormatLocale } from '../format';
import { say } from '../say';

const failure = (error: unknown) => {
  const code = error instanceof ApiFailure ? error.code : '';
  if (code === 'validation_failed') return say('Revise o nome (até 80 caracteres) e o fuso horário.');
  if (code === 'owner_only') return say('Somente o dono do grupo muda as configurações.');
  if (code === 'unauthorized') return say('Sua sessão terminou. Entre de novo.');
  if (code === 'reauth_failed') return say('A senha atual está incorreta.');
  return say('Não foi possível concluir. Tente de novo.');
};

const windowFailure = (error: unknown) => {
  const code = error instanceof ApiFailure ? error.code : '';
  if (code === 'window_invalid') return say('Janelas inválidas: revise sobreposição e a ordem dos horários.');
  if (code === 'windows_required') return say('O grupo precisa de ao menos uma janela.');
  if (code === 'validation_failed') return say('Revise nomes e horários (HH:MM; o fim pode ser 24:00).');
  if (code === 'owner_only') return say('Somente o dono do grupo muda as janelas do grupo.');
  if (code === 'unauthorized') return say('Sua sessão terminou. Entre de novo.');
  return say('Não foi possível concluir. Tente de novo.');
};

/** The signed-in password change (002/FR-027..FR-030): the current password re-authenticates
 *  (FR-029), the new one follows policy and breached list (FR-027), and every other session
 *  ends (FR-030), which the success notice says in plain words. */
const sessionFailure = (error: unknown) => {
  const code = error instanceof ApiFailure ? error.code : '';
  if (code === 'reauth_failed') return say('The current password is incorrect.');
  if (code === 'unauthorized') return say('Your session ended. Sign in again.');
  if (code === 'not_found') return say('That session is no longer active.');
  return say('The session could not be ended. Try again.');
};

const passwordFailure = (error: unknown) => {
  const code = error instanceof ApiFailure ? error.code : '';
  const fields = error instanceof ApiFailure ? error.fields : [];
  if (code === 'invalid_credentials') return say('A senha atual está incorreta.');
  if (code === 'password_breached') return say('Esta senha é muito comum. Escolha uma frase longa e única.');
  if (code === 'validation_failed' && fields.includes('password')) {
    return say('A senha nova precisa ter de 12 a 128 caracteres.');
  }
  if (code === 'unauthorized') return say('Sua sessão terminou. Entre de novo.');
  return say('Não foi possível alterar a senha. Tente de novo.');
};

type WindowRow = { key: string; name: string; startsAt: string; endsAt: string };

const rowsOf = (windows: RoutineWindow[]): WindowRow[] => windows.map((window) => ({
  key: window.id,
  name: window.name,
  startsAt: window.startsAt,
  endsAt: window.endsAt,
}));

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
  const [nextPassword, setNextPassword] = useState('');
  // The routine windows (001/FR-038): the owner edits the group's set; another member edits
  // the own override, and an empty override returns the member to the group's (AC-038.3).
  const [windowsOwner, setWindowsOwner] = useState(false);
  const [ownWindows, setOwnWindows] = useState(false);
  const [windowRows, setWindowRows] = useState<WindowRow[] | null>(null);
  const [sessions, setSessions] = useState<AccountSession[] | null>(null);
  const [ending, setEnding] = useState<{ id: string | null } | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [hasPassword, setHasPassword] = useState(true);
  const [googleLinked, setGoogleLinked] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!token) return undefined;
    let current = true;
    api.me(token).then((profile) => {
      if (current) {
        setHasPassword(profile.hasPassword);
        setGoogleLinked(profile.googleLinked);
      }
    }, () => undefined);
    api.listSessions(token).then((rows) => {
      if (current) setSessions(rows);
    }, (problem: unknown) => {
      if (current) setSessionError(sessionFailure(problem));
    });
    return () => { current = false; };
  }, [token]);

  useEffect(() => {
    // A late answer of an earlier load must not overwrite what the person already chose.
    let current = true;
    api.groupSettings(token).then((settings) => {
      if (current) {
        setSaved(settings);
        setMode(settings.confirmationMode);
      }
    }, (problem: unknown) => { if (current) setError(failure(problem)); });
    // The stock read doubles as the owner check, as on the Today page (decision 0011).
    Promise.all([
      api.windows(token),
      api.inventory(token, false).then(() => true, (problem: unknown) => {
        if (problem instanceof ApiFailure && problem.code === 'owner_only') return false;
        throw problem;
      }),
    ]).then(([routine, owner]) => {
      if (current) {
        setWindowsOwner(owner);
        setOwnWindows(routine.own);
        setWindowRows(rowsOf(routine.windows));
      }
    }, (problem: unknown) => { if (current) setError(windowFailure(problem)); });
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
      setNotice(say('Configurações salvas.'));
    }, (problem: unknown) => setError(failure(problem)));
  };

  const changeRow = (index: number, field: keyof WindowRow, value: string) => {
    setWindowRows((rows) => (rows ?? []).map((row, at) => (
      at === index ? { ...row, [field]: value } : row
    )));
  };

  const saveWindows = () => {
    const rows = (windowRows ?? []).map((row) => ({
      name: row.name.trim(),
      startsAt: row.startsAt,
      endsAt: row.endsAt,
    }));
    setError(null);
    setNotice(null);
    const call = windowsOwner
      ? api.saveGroupWindows(token, rows)
      : api.saveWindows(token, rows);
    void call.then((windows) => {
      setOwnWindows(!windowsOwner && rows.length > 0);
      setWindowRows(rowsOf(windows));
      setNotice(windowsOwner ? say('Janelas do grupo salvas.') : say('Suas janelas foram salvas.'));
    }, (problem: unknown) => setError(windowFailure(problem)));
  };

  const dropOwnWindows = () => {
    setError(null);
    setNotice(null);
    void api.saveWindows(token, []).then((windows) => {
      setOwnWindows(false);
      setWindowRows(rowsOf(windows));
      setNotice(say('Você voltou a usar as janelas do grupo.'));
    }, (problem: unknown) => setError(windowFailure(problem)));
  };

  const changePassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError(null);
    setNotice(null);
    api.changePassword({
      currentPassword: String(data.get('currentPassword') ?? ''),
      password: String(data.get('password') ?? ''),
    }).then(() => {
      form.reset();
      setNextPassword('');
      setNotice(say('Senha alterada. As outras sessões foram encerradas.'));
    }, (problem: unknown) => setError(passwordFailure(problem)));
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={say('Configurações')} description={say('Nome, fuso horário e confirmação das doses do grupo.')} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}
      <ProfessionalRequestCard token={token} />
      {saved ? (
        <Card>
          <CardHeader><CardTitle>{say('Grupo')}</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={save} className="space-y-5">
              <Field label={say('Nome do grupo')}>{(id) => <Input id={id} name="name" maxLength={80} defaultValue={saved.name} />}</Field>
              <Field label={say('Fuso horário')} hint={say('O dia da agenda e as validades seguem este fuso.')}>{(id) => (
                <Choice id={id} name="timeZone" defaultValue={saved.timeZone} required>
                  {zones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
                </Choice>
              )}
              </Field>
              <fieldset className="space-y-3">
                <legend className="text-sm font-medium">{say('Confirmação das doses')}</legend>
                <label className="flex gap-3 rounded-lg border border-border p-3 text-sm">
                  <input type="radio" name="mode" value="manual" checked={mode === 'manual'} onChange={() => setMode('manual')} className="mt-0.5 size-4" />
                  <span><span className="font-medium">{say('Manual')}</span><span className="block text-subtle">{say('Nada é registrado como feito sem você confirmar.')}</span></span>
                </label>
                <label className="flex gap-3 rounded-lg border border-border p-3 text-sm">
                  <input type="radio" name="mode" value="assume" checked={mode === 'assume'} onChange={() => setMode('assume')} className="mt-0.5 size-4" />
                  <span><span className="font-medium">{say('Assumir como feita')}</span><span className="block text-subtle">{say('No fim do dia, a dose pendente vira feita e baixa o estoque. Você pode desfazer.')}</span></span>
                </label>
                {mode === 'assume' && saved.confirmationMode === 'manual' ? (
                  <p className="rounded-lg border border-accent/30 bg-accent/10 p-3 text-sm">{say('Ao salvar, as doses pendentes de dias anteriores serão assumidas como feitas na próxima vez que a agenda abrir.')}</p>
                ) : null}
              </fieldset>
              <div className="flex justify-end"><Button type="submit">{say('Salvar configurações')}</Button></div>
            </form>
          </CardContent>
        </Card>
      ) : null}
      {windowRows ? (
        <Card>
          <CardHeader><CardTitle>{say('Janelas da rotina')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-subtle">
              {say('Cada dose entra na janela do seu horário e, no modo «Assumir como feita», fecha no fim\n              da janela. O fim é exclusivo; use 24:00 para a meia-noite.')}
            </p>
            {!windowsOwner && ownWindows ? (
              <p className="rounded-lg border border-accent/30 bg-accent/10 p-3 text-sm">{say('Você usa janelas próprias, no lugar das do grupo.')}</p>
            ) : null}
            {!windowsOwner && !ownWindows ? (
              <p className="rounded-lg border border-border bg-surface p-3 text-sm text-subtle">{say('Estas são as janelas do grupo. Ao salvar, você cria janelas próprias só para você.')}</p>
            ) : null}
            <ol className="space-y-2">
              {windowRows.map((row, index) => (
                <li key={row.key} data-testid="window-row" className="flex flex-wrap items-center gap-2">
                  <Input aria-label={`${say('Nome da janela ')}${index + 1}`} className="w-36" maxLength={40} value={row.name} onChange={(event) => changeRow(index, 'name', event.currentTarget.value)} />
                  <TimeField aria-label={`${say('Início da janela ')}${index + 1}`} className="w-28" value={row.startsAt} onChange={(event) => changeRow(index, 'startsAt', event.target.value)} />
                  <span className="text-sm text-subtle">{say('até')}</span>
                  <TimeField aria-label={`${say('Fim da janela ')}${index + 1}`} className="w-28" allowMidnight value={row.endsAt} onChange={(event) => changeRow(index, 'endsAt', event.target.value)} />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={`${say('Remover janela ')}${row.name || index + 1}`}
                    disabled={windowRows.length <= 1}
                    onClick={() => setWindowRows((rows) => (rows ?? [])
                      .filter(({ key }) => key !== row.key))}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={windowRows.length >= 8}
                onClick={() => setWindowRows((rows) => [...(rows ?? []), {
                  key: crypto.randomUUID(), name: '', startsAt: '', endsAt: '',
                }])}
              >
                <Plus /> {say('Adicionar janela')}
              </Button>
              <div className="flex gap-2">
                {!windowsOwner && ownWindows ? (
                  <Button type="button" variant="ghost" size="sm" onClick={dropOwnWindows}>{say('Voltar às janelas do grupo')}</Button>
                ) : null}
                <Button type="button" size="sm" data-testid="save-windows" onClick={saveWindows}>{say('Salvar janelas')}</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>{say('Security')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-subtle">
            {say('Active sessions for this account. Ending a session asks for the current password.')}
          </p>
          {sessionError && ending === null ? (
            <p role="alert" className="text-sm text-danger">{sessionError}</p>
          ) : null}
          {sessions === null && sessionError === null ? (
            <p className="text-sm">{say('Loading sessions.')}</p>
          ) : null}
          {sessions?.length === 0 ? <p className="text-sm">{say('No active sessions.')}</p> : null}
          <ul className="space-y-3">
            {(sessions ?? []).map((session) => (
              <li key={session.id} className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">
                    {session.device}
                    {session.current ? ` · ${say('This session')}` : ''}
                  </p>
                  <p className="text-xs text-subtle">
                    {say('Last used')} {new Date(session.lastUsedAt).toLocaleString(FormatLocale.tag())}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`${say('End')} ${session.device}`}
                  onClick={() => { setSessionError(null); setEnding({ id: session.id }); }}
                >
                  {say('End')}
                </Button>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="secondary"
            onClick={() => { setSessionError(null); setEnding({ id: null }); }}
          >
            {say('End all sessions')}
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{say('Senha')}</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={changePassword} className="space-y-5">
            <Field label={say('Senha atual')}>{(id) => (
              <Password id={id} name="currentPassword" autoComplete="current-password" />
            )}
            </Field>
            <Field label={say('Nova senha')} hint={say('De 12 a 128 caracteres, sem regras de composição; frases longas são mais fortes.')}>{(id) => (
              <Password
                id={id}
                autoComplete="new-password"
                onChange={(event) => setNextPassword(event.currentTarget.value)}
              />
            )}
            </Field>
            <PasswordStrengthMeter password={nextPassword} />
            <div className="flex justify-end"><Button type="submit">{say('Alterar senha')}</Button></div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{say('E-mail')}</CardTitle></CardHeader>
        <CardContent>
          <form
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              setError(null);
              setNotice(null);
              void api.changeEmail(token, {
                email: String(data.get('nextEmail') ?? ''),
                password: String(data.get('emailPassword') ?? '') || undefined,
              }).then(() => {
                setNotice(say('Enviamos um link para o e-mail novo. O endereço atual continua até você confirmar.'));
              }, (problem: unknown) => setError(failure(problem)));
            }}
          >
            <Field label={say('Novo e-mail')}>{(id) => (
              <Input id={id} name="nextEmail" type="email" autoComplete="email" required />
            )}
            </Field>
            {hasPassword ? (
              <Field label={say('Senha atual')}>{(id) => (
                <Password id={id} name="emailPassword" autoComplete="current-password" />
              )}
              </Field>
            ) : null}
            {googleLinked && !hasPassword ? (
              <GoogleSignIn
                onError={() => setError(say('Não foi possível confirmar com o Google. Tente de novo.'))}
                onToken={(idToken) => {
                  const email = (document.querySelector('[name="nextEmail"]') as HTMLInputElement | null)?.value ?? '';
                  void api.changeEmail(token, { email, idToken }).then(() => {
                    setNotice(say('Enviamos um link para o e-mail novo. O endereço atual continua até você confirmar.'));
                  }, (problem: unknown) => setError(failure(problem)));
                }}
              />
            ) : null}
            {hasPassword ? <div className="flex justify-end"><Button type="submit">{say('Alterar e-mail')}</Button></div> : null}
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{say('Exportar dados do grupo')}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>
            {say('Baixa o JSON do grupo e os arquivos guardados. O link vale uma vez e por pouco tempo.')}
          </p>
          <Button type="button" variant="secondary" onClick={() => setExporting(true)}>
            {say('Exportar dados')}
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{say('Encerrar a conta')}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>
            {say('Apaga a conta, o treino e a nutrição no servidor. Se outra conta\n            permanecer no grupo, o grupo passa para a conta mais antiga. Se esta\n            for a única, o grupo sai junto.')}
          </p>
          <Button type="button" variant="secondary" onClick={() => setClosing(true)}>
            {say('Encerrar conta')}
          </Button>
        </CardContent>
      </Card>
      <Dialog
        open={ending !== null}
        onClose={() => setEnding(null)}
        title={say('Confirm password')}
        description={say('The current password confirms that you are ending the session.')}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const password = String(new FormData(event.currentTarget).get('password') ?? '');
            const target = ending;
            if (!target) return;
            const request = target.id === null
              ? api.endAllSessions(token, { password })
              : api.endSession(token, target.id, { password });
            void request.then(async () => {
              const current = target.id === null
                || sessions?.some((session) => session.id === target.id && session.current);
              setEnding(null);
              if (current) {
                await signOut();
                await navigate('/entrar', { replace: true });
                return;
              }
              setSessions(await api.listSessions(token));
            }, (problem: unknown) => setSessionError(sessionFailure(problem)));
          }}
        >
          {sessionError ? <p role="alert" className="text-sm text-danger">{sessionError}</p> : null}
          {hasPassword ? (
            <Field label={say('Current password')}>{(id) => (
              <Password id={id} name="password" autoComplete="current-password" />
            )}
            </Field>
          ) : null}
          {googleLinked && !hasPassword ? (
            <GoogleSignIn
              onError={() => setSessionError(say('Não foi possível confirmar com o Google. Tente de novo.'))}
              onToken={(idToken) => {
                const target = ending;
                if (!target) return;
                const request = target.id === null
                  ? api.endAllSessions(token, { idToken })
                  : api.endSession(token, target.id, { idToken });
                void request.then(async () => {
                  const current = target.id === null
                    || sessions?.some((session) => session.id === target.id && session.current);
                  setEnding(null);
                  if (current) {
                    await signOut();
                    await navigate('/entrar', { replace: true });
                    return;
                  }
                  setSessions(await api.listSessions(token));
                }, (problem: unknown) => setSessionError(sessionFailure(problem)));
              }}
            />
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEnding(null)}>{say('Back')}</Button>
            {hasPassword ? <Button type="submit">{say('End')}</Button> : null}
          </div>
        </form>
      </Dialog>
      <Dialog
        open={exporting}
        onClose={() => setExporting(false)}
        title={say('Exportar dados do grupo')}
        description={say('A senha atual, ou um Google recente, confirma o pedido.')}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const password = String(new FormData(event.currentTarget).get('exportPassword') ?? '');
            void api.requestGroupExport(token, { password }).then(async (link) => {
              const payload = await api.downloadGroupExport(token, link.token);
              const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
              const href = URL.createObjectURL(blob);
              const anchor = document.createElement('a');
              anchor.href = href;
              anchor.download = 'grupo.json';
              anchor.click();
              URL.revokeObjectURL(href);
              setExporting(false);
              setNotice(say('Exportação baixada. O link não vale de novo.'));
            }, (problem: unknown) => setError(failure(problem)));
          }}
        >
          {hasPassword ? (
            <Field label={say('Senha atual')}>{(id) => (
              <Password id={id} name="exportPassword" autoComplete="current-password" />
            )}
            </Field>
          ) : null}
          {googleLinked && !hasPassword ? (
            <GoogleSignIn
              onError={() => setError(say('Não foi possível confirmar com o Google. Tente de novo.'))}
              onToken={(idToken) => {
                void api.requestGroupExport(token, { idToken }).then(async (link) => {
                  const payload = await api.downloadGroupExport(token, link.token);
                  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                  const href = URL.createObjectURL(blob);
                  const anchor = document.createElement('a');
                  anchor.href = href;
                  anchor.download = 'grupo.json';
                  anchor.click();
                  URL.revokeObjectURL(href);
                  setExporting(false);
                  setNotice(say('Exportação baixada. O link não vale de novo.'));
                }, (problem: unknown) => setError(failure(problem)));
              }}
            />
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setExporting(false)}>{say('Voltar')}</Button>
            {hasPassword ? <Button type="submit">{say('Baixar')}</Button> : null}
          </div>
        </form>
      </Dialog>
      <Dialog
        open={closing}
        onClose={() => setClosing(false)}
        title={say('Encerrar a conta')}
        description={say('Apaga a conta, o treino e a nutrição no servidor. Se outra conta permanecer no grupo, o grupo passa para a conta mais antiga. Se esta for a única, o grupo sai junto.')}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const password = String(new FormData(event.currentTarget).get('closePassword') ?? '');
            void api.closeAccount(token, { password }).then(async () => {
              await navigate('/entrar', { replace: true });
              await signOut();
            }, (problem: unknown) => setError(failure(problem)));
          }}
        >
          {hasPassword ? (
            <Field label={say('Senha atual')}>{(id) => (
              <Password id={id} name="closePassword" autoComplete="current-password" />
            )}
            </Field>
          ) : null}
          {googleLinked && !hasPassword ? (
            <GoogleSignIn
              onError={() => setError(say('Não foi possível confirmar com o Google. Tente de novo.'))}
              onToken={(idToken) => {
                void api.closeAccount(token, { idToken }).then(async () => {
                  await navigate('/entrar', { replace: true });
                  await signOut();
                }, (problem: unknown) => setError(failure(problem)));
              }}
            />
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setClosing(false)}>{say('Voltar')}</Button>
            {hasPassword ? <Button type="submit" variant="destructive">{say('Apagar a conta')}</Button> : null}
          </div>
        </form>
      </Dialog>
    </div>
  );
}
