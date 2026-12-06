import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react';
import { AuthLayout, Button, Field, Input, Logo } from '@x-nurse/ui';
import { ApiFailure, type AdminSignInResponse } from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

type Step =
  | { kind: 'password' }
  | { kind: 'code'; email: string; password: string }
  | { kind: 'enroll'; ticket: string; secret: string; uri: string };

const value = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');

export function OfficeSignIn() {
  const go = useNavigate();
  const { start } = useOfficeSession();
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const follow = (result: AdminSignInResponse, email: string, password: string) => {
    if (result.status === 'signed_in') {
      start(result);
      go('/painel', { replace: true });
    } else if (result.status === 'code_required') {
      setStep({ kind: 'code', email, password });
    } else {
      setStep({ kind: 'enroll', ticket: result.ticket, secret: result.secret, uri: result.uri });
    }
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError(null);
    try {
      if (step.kind === 'password') {
        const email = value(form, 'email');
        const password = value(form, 'password');
        follow(await api.adminSignIn({ email, password }), email, password);
      } else if (step.kind === 'code') {
        follow(await api.adminSignIn({ email: step.email, password: step.password, code: value(form, 'code') }), step.email, step.password);
      } else {
        const session = await api.adminEnroll(step.ticket, value(form, 'code'));
        start(session);
        go('/painel', { replace: true });
      }
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.code === 'rate_limited') {
        setError('Muitas tentativas. Aguarde 15 minutos e tente de novo.');
      } else {
        setError(step.kind === 'password' ? 'E-mail ou senha incorretos.' : 'Código inválido ou já usado.');
      }
    } finally {
      setBusy(false);
    }
  };

  const titles = {
    password: ['Entrar no backoffice', 'Use sua conta de operador.'],
    code: ['Verificação em duas etapas', 'Digite o código de 6 dígitos do seu app autenticador.'],
    enroll: ['Ative a verificação em duas etapas', 'Obrigatória para o seu papel antes de qualquer tela.'],
  } as const;
  const [title, description] = titles[step.kind];

  return (
    <AuthLayout
      brand={<Logo suffix="backoffice" />}
      aside={(
        <div className="max-w-md space-y-4">
          <p className="flex items-center gap-2 text-sm font-medium text-accent"><ShieldAlert className="size-4" aria-hidden />Acesso restrito a operadores</p>
          <p className="text-sm text-muted">Toda entrada fica registrada na auditoria com operador, horário e origem.</p>
        </div>
      )}
    >
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted">{description}</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        {step.kind === 'password' ? (
          <>
            <Field label="E-mail">{(id) => <Input id={id} name="email" type="email" autoComplete="username" required maxLength={254} />}</Field>
            <Field label="Senha">{(id) => <Input id={id} name="password" type="password" autoComplete="current-password" required minLength={12} maxLength={128} />}</Field>
            <Button type="submit" className="w-full" disabled={busy}><KeyRound /> Continuar</Button>
          </>
        ) : (
          <>
            {step.kind === 'enroll' ? (
              <div className="space-y-2 rounded-lg border border-border p-4 text-sm">
                <p>Adicione esta conta no seu app autenticador. Chave para digitar:</p>
                <code data-testid="totp-secret" className="block break-all font-mono text-base">{step.secret}</code>
                <a href={step.uri} className="text-primary hover:underline">Abrir no app autenticador</a>
              </div>
            ) : null}
            <Field label="Código">{(id) => <Input id={id} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required className="text-center font-mono text-2xl tracking-[0.5em]" />}</Field>
            <Button type="submit" className="w-full" disabled={busy}><ShieldCheck /> Verificar</Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => { setStep({ kind: 'password' }); setError(null); }}>Voltar</Button>
          </>
        )}
        {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      </form>
    </AuthLayout>
  );
}
