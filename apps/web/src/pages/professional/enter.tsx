import {
  type FormEvent, useEffect, useState,
} from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Check, Copy, Smartphone } from 'lucide-react';
import {
  Button, Field, Input, MaskedInput,
} from '@x-nurse/ui';
import type { AdminSignInResponse } from '@x-nurse/contracts';
import { api } from '../../api';
import { Password, PasswordStrengthMeter } from '../../password';
import { field, Notice, Shell } from '../auth';
import { RegistrationFields, registrationOf } from './registration';
import { codeOf, useProfessional } from './session';

const limited = 'Muitas tentativas. Aguarde 15 minutos e tente de novo.';

const link = 'text-primary hover:underline';

type Step =
  | { kind: 'password' }
  | { kind: 'code'; email: string; password: string }
  | { kind: 'enroll'; ticket: string; secret: string; uri: string };

function EnrollKey({ secret, uri }: { secret: string; uri: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3 rounded-lg border border-border p-4 text-sm">
      <p>No app autenticador, adicione uma conta e digite esta chave:</p>
      <div className="flex items-start gap-2">
        <code data-testid="totp-secret" className="min-w-0 flex-1 break-all font-mono text-base">{secret}</code>
        <Button
          variant="outline"
          size="sm"
          aria-live="polite"
          onClick={() => {
            navigator.clipboard.writeText(secret)
              .then(() => setCopied(true), () => setCopied(false));
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? 'Copiada' : 'Copiar'}
        </Button>
      </div>
      <a href={uri} className="inline-flex items-center gap-2 font-medium text-primary hover:underline">
        <Smartphone className="size-4" aria-hidden />
        Abrir no app autenticador deste aparelho
      </a>
    </div>
  );
}

/** Sign-in with the second factor always asked (021/FR-020, AC-020.1). */
export function ProfessionalSignInPage() {
  const go = useNavigate();
  const { start, invitation } = useProfessional();
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const follow = (result: AdminSignInResponse, email: string, password: string) => {
    if (result.status === 'signed_in') {
      start(result);
      go(invitation === null ? '/profissional' : '/profissional/convite', { replace: true });
    } else if (result.status === 'code_required') {
      setStep({ kind: 'code', email, password });
    } else {
      setStep({
        kind: 'enroll', ticket: result.ticket, secret: result.secret, uri: result.uri,
      });
    }
  };
  const send = (form: HTMLFormElement): Promise<void> => {
    if (step.kind === 'enroll') {
      return api.professionalEnroll(step.ticket, field(form, 'code'))
        .then((session) => follow(session, '', ''));
    }
    const { email, password } = step.kind === 'code'
      ? step : { email: field(form, 'email'), password: field(form, 'password') };
    const code = step.kind === 'code' ? { code: field(form, 'code') } : {};
    return api.professionalSignIn({ email, password, ...code })
      .then((result) => follow(result, email, password));
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    send(event.currentTarget).catch((failure: unknown) => {
      if (codeOf(failure) === 'rate_limited') {
        setError(limited);
      } else if (['invalid_credentials', 'invalid_code'].includes(codeOf(failure))) {
        setError(step.kind === 'password'
          ? 'E-mail ou senha incorretos.'
          : 'Código inválido ou já usado. Espere o próximo código do app e tente de novo.');
      } else {
        setError('Não foi possível entrar. Tente de novo.');
      }
    }).finally(() => setBusy(false));
  };
  const titles = {
    password: ['Área profissional', 'Leia o acompanhamento de quem autorizou você.'],
    code: ['Verificação em duas etapas', 'Digite o código de 6 dígitos do seu app autenticador.'],
    enroll: ['Ative a verificação em duas etapas', 'A conta profissional só abre com ela.'],
  };
  const [title, description] = titles[step.kind] as [string, string];
  return (
    <Shell
      title={title}
      description={description}
      footer={(
        <>
          Ainda não tem conta profissional?
          {' '}
          <Link to="/profissional/cadastro" className={link}>Fazer cadastro</Link>
        </>
      )}
    >
      <form key={step.kind} onSubmit={submit} className="space-y-4">
        {invitation === null ? null : <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted">Entre para aceitar o convite.</p>}
        {step.kind === 'password' ? (
          <>
            <Field label="E-mail">{(id) => <MaskedInput mask="email" id={id} name="email" required maxLength={254} />}</Field>
            <Field label="Senha">{(id) => <Password id={id} autoComplete="current-password" />}</Field>
          </>
        ) : (
          <>
            {step.kind === 'enroll' ? <EnrollKey secret={step.secret} uri={step.uri} /> : null}
            <Field label="Código de 6 dígitos">
              {(id) => <Input id={id} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />}
            </Field>
          </>
        )}
        {error === null ? null : <Notice tone="danger" title={error} />}
        <Button type="submit" className="w-full" disabled={busy}>{step.kind === 'password' ? 'Continuar' : 'Verificar'}</Button>
        {step.kind === 'password' ? (
          <p className="text-center text-sm"><Link to="/profissional/esqueci-a-senha" className={link}>Esqueci minha senha</Link></p>
        ) : (
          <Button variant="ghost" className="w-full" onClick={() => { setError(null); setStep({ kind: 'password' }); }}>Voltar</Button>
        )}
      </form>
    </Shell>
  );
}

const enterInstead = (
  <>
    Já tem conta profissional?
    {' '}
    <Link to="/profissional/entrar" className={link}>Entrar</Link>
  </>
);

const emailField = (
  <Field label="E-mail" hint="Diferente do e-mail da sua conta pessoal, se você tiver uma.">
    {(id) => <MaskedInput mask="email" id={id} name="email" required maxLength={254} />}
  </Field>
);

/** One form that answers with a mailed link, whatever the address (021/FR-020). */
function MailedForm({
  send, label, children, sent,
}: {
  send: (form: HTMLFormElement) => Promise<void>;
  label: string;
  children: React.ReactNode;
  sent: string;
}) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    send(event.currentTarget).then(() => setDone(true), (failure: unknown) => {
      const messages: Record<string, string> = {
        rate_limited: limited, validation_failed: 'Confira os campos e tente de novo.',
      };
      setError(messages[codeOf(failure)] ?? 'Não foi possível enviar. Tente de novo.');
    }).finally(() => setBusy(false));
  };
  return done ? <Notice tone="success" title="Verifique seu e-mail">{sent}</Notice> : (
    <form onSubmit={submit} className="space-y-4">
      {children}
      {error === null ? null : <Notice tone="danger" title={error} />}
      <Button type="submit" className="w-full" disabled={busy}>{label}</Button>
    </form>
  );
}

export function ProfessionalSignUpPage() {
  return (
    <Shell title="Cadastro profissional" description="Nossa equipe confere o seu registro antes de liberar os convites." footer={enterInstead}>
      <MailedForm
        label="Enviar cadastro"
        sent="Enviamos um link para definir a senha. Ele vale por 24 horas. Depois de entrar, você acompanha a conferência do registro."
        send={(form) => api.professionalSignUp({ ...registrationOf(form), email: field(form, 'email') })}
      >
        {emailField}
        <RegistrationFields />
      </MailedForm>
    </Shell>
  );
}

export function ProfessionalLinkPage() {
  return (
    <Shell title="Nova senha" description="Enviaremos um link para o e-mail da conta profissional." footer={enterInstead}>
      <MailedForm
        label="Enviar link"
        sent="Se este e-mail tiver uma conta profissional, enviamos um link para definir a senha. Ele vale por 24 horas."
        send={(form) => api.professionalPasswordLink(field(form, 'email'))}
      >
        <Field label="E-mail">{(id) => <MaskedInput mask="email" id={id} name="email" required maxLength={254} />}</Field>
      </MailedForm>
    </Shell>
  );
}

/** The token travels in the fragment, never to a server log, and leaves the address at once. */
function useFragment(): string {
  const [token] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);
  return token;
}

export function ProfessionalPasswordPage() {
  const token = useFragment();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState('');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    api.professionalSetPassword(token, field(event.currentTarget, 'password'))
      .then(() => setDone(true), (failure: unknown) => {
        const messages: Record<string, string> = {
          rate_limited: limited,
          invalid_token: 'Link inválido ou expirado. Peça um novo em Esqueci minha senha.',
          password_breached: 'Esta senha é muito comum. Escolha uma frase longa e única.',
          validation_failed: 'A senha precisa ter de 12 a 128 caracteres.',
        };
        setError(messages[codeOf(failure)] ?? 'Não foi possível salvar a senha. Tente de novo.');
      }).finally(() => setBusy(false));
  };
  return (
    <Shell title="Defina sua senha" description="Senha da conta profissional." footer={<Link to="/profissional/entrar" className={link}>Ir para entrar</Link>}>
      {done ? <Notice tone="success" title="Senha salva">Entre para ativar a verificação em duas etapas.</Notice> : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Senha" hint="De 12 a 128 caracteres. Frases longas são mais fortes.">
            {(id) => <Password id={id} autoComplete="new-password" onChange={(event) => setPassword(event.currentTarget.value)} />}
          </Field>
          <PasswordStrengthMeter password={password} />
          {error === null ? null : <Notice tone="danger" title={error} />}
          <Button type="submit" className="w-full" disabled={busy}>Salvar senha</Button>
        </form>
      )}
    </Shell>
  );
}

/**
 * Accepting an invitation (021/FR-022, FR-023). Opening the link accepts nothing; the professional
 * presses the button, after the sign-in.
 */
export function ProfessionalInvitationPage() {
  const fragment = useFragment();
  const { session, invitation, keepInvitation } = useProfessional();
  const token = fragment === '' ? invitation : fragment;
  const [result, setResult] = useState<'idle' | 'sending' | 'accepted' | string>('idle');
  useEffect(() => {
    if (fragment !== '') {
      keepInvitation(fragment);
    }
  }, [fragment, keepInvitation]);
  if (session === null) {
    // The invitation is in memory before the sign-in opens.
    return invitation === null && token !== null ? null : <Navigate to="/profissional/entrar" replace />;
  }
  const accept = () => {
    setResult('sending');
    api.acceptGrant(session.token, token ?? '').then(() => {
      setResult('accepted');
      keepInvitation(null);
    }, (failure: unknown) => setResult(codeOf(failure)));
  };
  const problems: Record<string, string> = {
    not_approved: 'Seu registro ainda não foi aprovado. O convite continua valendo: deixe esta página aberta ou abra o link de novo depois da aprovação.',
    invalid_invitation: 'Este convite já foi usado, substituído ou passou dos 7 dias. Peça um novo à pessoa.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
  };
  const waiting = result === 'idle' || result === 'sending';
  return (
    <Shell title="Convite de acompanhamento" description="Uma pessoa quer abrir parte da nutrição dela para você ler." footer={<Link to="/profissional" className={link}>Ir para a área profissional</Link>}>
      {waiting && token !== null ? (
        <>
          <p className="text-sm text-muted">Ao aceitar, seu nome e registro aparecem para ela. Você só lê depois que ela confirmar, e cada leitura fica no histórico dela.</p>
          <Button className="w-full" disabled={result === 'sending'} onClick={accept}>Aceitar convite</Button>
        </>
      ) : null}
      {waiting && token === null ? <Notice tone="danger" title="Abra o link do convite de novo." /> : null}
      {result === 'accepted' ? <Notice tone="success" title="Convite aceito">Agora a pessoa confere o seu registro e confirma. Depois disso ela aparece na sua lista.</Notice> : null}
      {waiting || result === 'accepted' ? null : (
        <Notice tone="danger" title={problems[result] ?? 'Não foi possível aceitar. Tente de novo.'} />
      )}
      {waiting || ['accepted', 'invalid_invitation', 'session_ended'].includes(result) ? null : (
        <Button variant="outline" className="w-full" onClick={accept}>Tentar aceitar de novo</Button>
      )}
    </Shell>
  );
}
