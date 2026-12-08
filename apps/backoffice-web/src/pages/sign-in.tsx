import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Check, Copy, KeyRound, ShieldAlert, ShieldCheck,
} from 'lucide-react';
import {
  AuthLayout, Button, Field, Input, Logo,
} from '@x-nurse/ui';
import { ApiFailure, type AdminSignInResponse } from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

type Step =
  | { kind: 'password' }
  | { kind: 'code'; email: string; password: string }
  | { kind: 'enroll'; ticket: string; secret: string; uri: string };

const value = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');

/** Brand illustration for the sign-in panel: a live pulse in the approved electric blues. */
function BrandArt() {
  return (
    <svg viewBox="0 0 480 260" className="w-full max-w-lg" role="img" aria-label="Pulso de operação do x-nurse em azul elétrico">
      <defs>
        <linearGradient id="pulse" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#60a5fa" />
          <stop offset="1" stopColor="#38bdf8" />
        </linearGradient>
        <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#60a5fa" stopOpacity="0.35" />
          <stop offset="1" stopColor="#60a5fa" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="1" y="1" width="478" height="258" rx="16" fill="#0e1729" stroke="#22304d" />
      {[52, 92, 132, 172, 212].map((y) => (
        <line key={y} x1="24" y1={y} x2="456" y2={y} stroke="#22304d" strokeOpacity="0.5" strokeDasharray="2 6" />
      ))}
      <ellipse cx="240" cy="132" rx="180" ry="70" fill="url(#halo)" />
      <path
        d="M24 132 h96 l18 -44 26 88 20 -64 14 20 h84 l16 -32 22 56 16 -24 h96"
        fill="none"
        stroke="url(#pulse)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="240" cy="132" r="5" fill="#38bdf8" />
      <circle cx="240" cy="132" r="11" fill="none" stroke="#38bdf8" strokeOpacity="0.4" />
      <text x="24" y="34" fill="#7d92ac" fontFamily="JetBrains Mono, monospace" fontSize="11" letterSpacing="2">OPERAÇÃO · TEMPO REAL</text>
      <text x="24" y="238" fill="#7d92ac" fontFamily="JetBrains Mono, monospace" fontSize="11">auditoria em cada ação</text>
      <circle cx="436" cy="28" r="4" fill="#34d399" />
      <text x="404" y="32" fill="#7d92ac" fontFamily="JetBrains Mono, monospace" fontSize="11" textAnchor="end">online</text>
    </svg>
  );
}

export function OfficeSignIn() {
  const go = useNavigate();
  const { start } = useOfficeSession();
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const follow = (result: AdminSignInResponse, email: string, password: string) => {
    if (result.status === 'signed_in') {
      start(result);
      go('/painel', { replace: true });
    } else if (result.status === 'code_required') {
      setStep({ kind: 'code', email, password });
    } else {
      setStep({
        kind: 'enroll', ticket: result.ticket, secret: result.secret, uri: result.uri,
      });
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
      } else if (step.kind === 'password') {
        setError('E-mail ou senha incorretos.');
      } else if (step.kind === 'code') {
        setError('Código inválido ou já usado. Aguarde um novo código no app autenticador e tente de novo.');
      } else {
        setError('Código inválido ou já usado. Se a janela de ativação expirou, volte e entre de novo para gerar uma nova chave.');
      }
    } finally {
      setBusy(false);
    }
  };

  const copySecret = async () => {
    if (step.kind !== 'enroll') {
      return;
    }
    try {
      await navigator.clipboard.writeText(step.secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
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
      illustration={<BrandArt />}
      aside={(
        <div className="max-w-md space-y-4">
          <p className="flex items-center gap-2 text-sm font-medium text-primary"><ShieldAlert className="size-4" aria-hidden />Acesso restrito a operadores</p>
          <p className="text-sm text-muted">Toda entrada fica registrada na auditoria com operador, horário e origem.</p>
          <p className="font-mono text-[11px] uppercase tracking-widest text-subtle">x-nurse · operação · sessão de 30 min</p>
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
              <div className="space-y-3 rounded-lg border border-border p-4 text-sm">
                <p>Adicione esta conta no seu app autenticador. Chave para digitar:</p>
                <div className="flex items-start gap-2">
                  <code data-testid="totp-secret" className="flex-1 break-all font-mono text-base">{step.secret}</code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-live="polite"
                    onClick={() => { void copySecret(); }}
                  >
                    {copied ? <Check className="text-success" /> : <Copy />}
                    {copied ? 'Copiada' : 'Copiar chave'}
                  </Button>
                </div>
                <a href={step.uri} className="inline-block text-primary hover:underline">Abrir no app autenticador</a>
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
