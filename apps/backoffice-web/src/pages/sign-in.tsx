import { type FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import {
  Check, Copy, KeyRound, ShieldAlert, ShieldCheck,
} from 'lucide-react';
import {
  AuthLayout, Button, Field, Input, Logo,
} from '@x-nurse/ui';
import { ApiFailure, type AdminSignInResponse } from '@x-nurse/contracts';
import { api } from '../api';
import { devLogin } from '../dev-login';
import { enrollmentQr } from '../enrollment-qr';
import { useOfficeSession } from '../session';
import { LanguageSwitch, useLanguage } from '../language';
import { SessionSkeleton } from '../load-state';

type Step =
  | { kind: 'password' }
  | { kind: 'code'; email: string; password: string }
  | { kind: 'enroll'; ticket: string; secret: string; uri: string };

const value = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');

/** Decorative security motif for the sign-in panel. */
function BrandArt() {
  return (
    <svg viewBox="0 0 480 260" className="w-full max-w-lg" aria-hidden="true" focusable="false">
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
      <path d="M240 54 l65 24 v42 c0 44 -27 68 -65 85 -38 -17 -65 -41 -65 -85 V78 z" fill="#0e1729" stroke="url(#pulse)" strokeWidth="3" strokeLinejoin="round" />
      <path d="M213 127 l18 18 38 -42" fill="none" stroke="url(#pulse)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M56 132 h82 M342 132 h82 M104 82 h38 M338 182 h38" fill="none" stroke="#60a5fa" strokeOpacity="0.35" strokeWidth="2" />
      <g fill="#60a5fa" fillOpacity="0.6"><circle cx="56" cy="132" r="4" /><circle cx="424" cy="132" r="4" /><circle cx="104" cy="82" r="3" /><circle cx="376" cy="182" r="3" /></g>
    </svg>
  );
}

/** Where sign-in leads. Anything that is not a path of this application is refused. */
export function officeAddress(asked: unknown): string {
  return typeof asked === 'string' && /^\/(?![/\\])/u.test(asked) ? asked : '/painel';
}

export function OfficeSignIn() {
  const go = useNavigate();
  const from = officeAddress((useLocation().state as { from?: unknown } | null)?.from);
  const { start, session, ready } = useOfficeSession();
  const { t } = useLanguage();
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const follow = (result: AdminSignInResponse, email: string, password: string) => {
    if (result.status === 'signed_in') {
      start(result);
      go(from, { replace: true });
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
        const enrollFactor = new FormData(form).has('enrollFactor');
        const input = { email, password, ...(enrollFactor ? { enrollFactor } : {}) };
        follow(await api.adminSignIn(input), email, password);
      } else if (step.kind === 'code') {
        follow(await api.adminSignIn({ email: step.email, password: step.password, code: value(form, 'code') }), step.email, step.password);
      } else {
        const enrolled = await api.adminEnroll(step.ticket, value(form, 'code'));
        start(enrolled);
        go(from, { replace: true });
      }
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.code === 'rate_limited') {
        setError(t(
          'Muitas tentativas. Aguarde 15 minutos e tente de novo.',
          'Too many attempts. Wait 15 minutes and try again.',
        ));
      } else if (step.kind === 'password') {
        setError(t('E-mail ou senha incorretos.', 'Wrong e-mail or password.'));
      } else if (step.kind === 'code') {
        setError(t(
          'Código inválido ou já usado. Aguarde um novo código no app autenticador e tente de novo.',
          'Invalid or used code. Wait for a new code in the authenticator app and try again.',
        ));
      } else {
        setError(t(
          'Código inválido ou já usado. Se a janela de ativação expirou, volte e entre de novo para gerar uma nova chave.',
          'Invalid or used code. If the setup window expired, go back and sign in again for a new key.',
        ));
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
    password: [t('Entrar no backoffice', 'Sign in to the backoffice'), t('Use sua conta de operador.', 'Use your operator account.')],
    code: [
      t('Verificação em duas etapas', 'Two-step verification'),
      t('Digite o código de 6 dígitos do seu app autenticador.', 'Enter the 6-digit code from your authenticator app.'),
    ],
    enroll: [
      t('Ative a verificação em duas etapas', 'Turn on two-step verification'),
      t('Confirme o código do autenticador para concluir a ativação.', 'Enter the code from your authenticator to finish setup.'),
    ],
  };
  const [title, description] = titles[step.kind];
  const login = devLogin('operator');

  if (!ready) {
    return <SessionSkeleton label={t('Abrindo a sessão', 'Opening the session')} />;
  }
  if (session) {
    return <Navigate to={from} replace />;
  }

  return (
    <AuthLayout
      brand={<Logo suffix="backoffice" />}
      illustration={<BrandArt />}
      aside={(
        <div className="max-w-md space-y-4">
          <p className="flex items-center gap-2 text-sm font-medium text-primary"><ShieldAlert className="size-4" aria-hidden />{t('Acesso restrito a operadores', 'Operators only')}</p>
          <p className="text-sm text-muted">
            {t(
              'Toda entrada fica registrada na auditoria com operador, horário e origem.',
              'Every sign-in is audited with the operator, time, and origin.',
            )}
          </p>
          <p className="font-mono text-[11px] uppercase tracking-widest text-subtle">{t('x-nurse · operação · sessão de 30 min', 'x-nurse · operations · 30 min session')}</p>
        </div>
      )}
    >
      <div className="mb-4 flex justify-end"><LanguageSwitch /></div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted">{description}</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        {step.kind === 'password' ? (
          <>
            <Field label={t('E-mail', 'E-mail')}>{(id) => <Input id={id} name="email" type="email" autoComplete="username" required maxLength={254} defaultValue={login?.email} />}</Field>
            <Field label={t('Senha', 'Password')}>{(id) => <Input id={id} name="password" type="password" autoComplete="current-password" required minLength={12} maxLength={128} defaultValue={login?.password} />}</Field>
            {login ? <p className="text-xs text-muted">{import.meta.env.DEV ? t(
              'A conta de operador já está preenchida. O primeiro acesso pede o segundo fator.',
              'The operator account is filled in. The first sign-in asks for the second factor.',
            ) : t(
              'A conta de operador já está preenchida.',
              'The operator account is filled in.',
            )}</p> : null}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="enrollFactor" className="mt-1" disabled={busy} />
              <span>
                {t('Ativar o segundo fator neste acesso', 'Set up two-step verification when I sign in')}
                <span className="mt-1 block text-xs text-muted">
                  {t(
                    'Para suporte e superadministradores, a verificação é sempre obrigatória.',
                    'Support staff and super admins always need two-step verification.',
                  )}
                </span>
              </span>
            </label>
            <Button type="submit" className="w-full" disabled={busy}><KeyRound /> {t('Continuar', 'Continue')}</Button>
          </>
        ) : (
          <>
            {step.kind === 'enroll' ? (
              <div className="space-y-3 rounded-lg border border-border p-4 text-sm">
                <p>{t(
                  'Aponte a câmera do app autenticador para o QR code.',
                  'Point your authenticator app camera at the QR code.',
                )}</p>
                <div
                  className="mx-auto aspect-square w-56 rounded-lg bg-white p-3"
                  data-testid="totp-qr"
                  dangerouslySetInnerHTML={{
                    __html: enrollmentQr(step.uri, t(
                      'QR code para o app autenticador',
                      'QR code for the authenticator app',
                    )),
                  }}
                />
                <p>{t('Se não puder escanear, digite a chave:', 'If you cannot scan, type the key:')}</p>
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
                    {copied ? t('Copiada', 'Copied') : t('Copiar chave', 'Copy key')}
                  </Button>
                </div>
                <a href={step.uri} className="inline-block text-primary hover:underline">{t('Abrir no app autenticador', 'Open in the authenticator app')}</a>
              </div>
            ) : null}
            <Field label={t('Código', 'Code')}>{(id) => <Input id={id} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required className="text-center font-mono text-2xl tracking-[0.5em]" />}</Field>
            <Button type="submit" className="w-full" disabled={busy}><ShieldCheck /> {t('Verificar', 'Verify')}</Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => { setStep({ kind: 'password' }); setError(null); }}>{t('Voltar', 'Back')}</Button>
          </>
        )}
        {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      </form>
    </AuthLayout>
  );
}
