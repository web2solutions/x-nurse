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
import { passwordCopy } from './copy';
import { RegistrationFields, registrationOf } from './registration';
import { codeOf, useProfessional } from './session';

const limited = 'Too many attempts. Wait 15 minutes and try again.';

const link = 'text-primary hover:underline';

function ProfessionalAside() {
  return (
    <p className="max-w-md text-3xl font-semibold leading-tight tracking-tight">
      The records your people choose to open,
      {' '}
      <span className="text-primary">ready to read.</span>
    </p>
  );
}

type Step =
  | { kind: 'password' }
  | { kind: 'code'; email: string; password: string }
  | { kind: 'enroll'; ticket: string; secret: string; uri: string };

function EnrollKey({ secret, uri }: { secret: string; uri: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3 rounded-lg border border-border p-4 text-sm">
      <p>In your authenticator app, add an account and enter this key:</p>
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
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <a href={uri} className="inline-flex items-center gap-2 font-medium text-primary hover:underline">
        <Smartphone className="size-4" aria-hidden />
        Open in the authenticator app on this device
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
          ? 'Wrong email or password.'
          : 'This code is invalid or already used. Wait for the next code in the app and try again.');
      } else {
        setError('Could not sign in. Try again.');
      }
    }).finally(() => setBusy(false));
  };
  const titles = {
    password: ['Professional area', 'Read the nutrition records of the people who gave you access.'],
    code: ['Two-step verification', 'Enter the 6-digit code from your authenticator app.'],
    enroll: ['Set up two-step verification', 'A professional account opens only with it.'],
  };
  const [title, description] = titles[step.kind] as [string, string];
  return (
    <Shell aside={<ProfessionalAside />}
      title={title}
      description={description}
      footer={(
        <>
          No professional account yet?
          {' '}
          <Link to="/profissional/cadastro" className={link}>Register</Link>
        </>
      )}
    >
      <form key={step.kind} onSubmit={submit} className="space-y-4">
        {invitation === null ? null : <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted">Sign in to accept the invitation.</p>}
        {step.kind === 'password' ? (
          <>
            <Field label="Email">{(id) => <MaskedInput mask="email" placeholder="name@domain" id={id} name="email" required maxLength={254} />}</Field>
            <Field label="Password">{(id) => <Password id={id} autoComplete="current-password" labels={passwordCopy} />}</Field>
          </>
        ) : (
          <>
            {step.kind === 'enroll' ? <EnrollKey secret={step.secret} uri={step.uri} /> : null}
            <Field label="6-digit code">
              {(id) => <Input id={id} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />}
            </Field>
          </>
        )}
        {error === null ? null : <Notice tone="danger" title={error} />}
        <Button type="submit" className="w-full" disabled={busy}>{step.kind === 'password' ? 'Continue' : 'Verify'}</Button>
        {step.kind === 'password' ? (
          <p className="text-center text-sm"><Link to="/profissional/esqueci-a-senha" className={link}>Forgot your password?</Link></p>
        ) : (
          <Button variant="ghost" className="w-full" onClick={() => { setError(null); setStep({ kind: 'password' }); }}>Back</Button>
        )}
      </form>
    </Shell>
  );
}

const enterInstead = (
  <>
    Already have a professional account?
    {' '}
    <Link to="/profissional/entrar" className={link}>Sign in</Link>
  </>
);

const emailField = (
  <Field label="Email" hint="Not the email of your personal account, if you have one.">
    {(id) => <MaskedInput mask="email" placeholder="name@domain" id={id} name="email" required maxLength={254} />}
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
        rate_limited: limited, validation_failed: 'Check the fields and try again.',
      };
      setError(messages[codeOf(failure)] ?? 'Could not send. Try again.');
    }).finally(() => setBusy(false));
  };
  return done ? <Notice tone="success" title="Check your email">{sent}</Notice> : (
    <form onSubmit={submit} className="space-y-4">
      {children}
      {error === null ? null : <Notice tone="danger" title={error} />}
      <Button type="submit" className="w-full" disabled={busy}>{label}</Button>
    </form>
  );
}

export function ProfessionalSignUpPage() {
  return (
    <Shell aside={<ProfessionalAside />} title="Professional registration" description="Our team checks your registration before you can accept invitations." footer={enterInstead}>
      <MailedForm
        label="Submit registration"
        sent="We sent a link to set your password. It works for 24 hours. After you sign in, you can follow the check of your registration."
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
    <Shell aside={<ProfessionalAside />} title="New password" description="We will send a link to the email of the professional account." footer={enterInstead}>
      <MailedForm
        label="Send link"
        sent="If this email has a professional account, we sent a link to set the password. It works for 24 hours."
        send={(form) => api.professionalPasswordLink(field(form, 'email'))}
      >
        <Field label="Email">{(id) => <MaskedInput mask="email" placeholder="name@domain" id={id} name="email" required maxLength={254} />}</Field>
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
          invalid_token: 'This link is invalid or expired. Ask for a new one under Forgot your password?',
          password_breached: 'This password is very common. Choose a long and unique phrase.',
          validation_failed: 'The password needs 12 to 128 characters.',
        };
        setError(messages[codeOf(failure)] ?? 'Could not save the password. Try again.');
      }).finally(() => setBusy(false));
  };
  return (
    <Shell aside={<ProfessionalAside />} title="Set your password" description="Password of the professional account." footer={<Link to="/profissional/entrar" className={link}>Go to sign in</Link>}>
      {done ? <Notice tone="success" title="Password saved">Sign in to set up two-step verification.</Notice> : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Password" hint="12 to 128 characters. Long phrases are stronger.">
            {(id) => <Password id={id} autoComplete="new-password" labels={passwordCopy} onChange={(event) => setPassword(event.currentTarget.value)} />}
          </Field>
          <PasswordStrengthMeter password={password} labels={passwordCopy} />
          {error === null ? null : <Notice tone="danger" title={error} />}
          <Button type="submit" className="w-full" disabled={busy}>Save password</Button>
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
    not_approved: 'Your registration is not approved yet. The invitation still works: keep this page open, or open the link again after the approval.',
    invalid_invitation: 'This invitation was used, replaced, or is older than 7 days. Ask the person for a new one.',
    session_ended: 'Your session ended. Sign in again.',
  };
  const waiting = result === 'idle' || result === 'sending';
  return (
    <Shell aside={<ProfessionalAside />} title="Invitation from a person" description="They want to open part of their nutrition records for you to read." footer={<Link to="/profissional" className={link}>Go to the professional area</Link>}>
      {waiting && token !== null ? (
        <>
          <p className="text-sm text-muted">When you accept, they see your name and registration. You can read only after they confirm, and each read stays in their history.</p>
          <Button className="w-full" disabled={result === 'sending'} onClick={accept}>Accept invitation</Button>
        </>
      ) : null}
      {waiting && token === null ? <Notice tone="danger" title="Open the invitation link again." /> : null}
      {result === 'accepted' ? <Notice tone="success" title="Invitation accepted">Now the person checks your registration and confirms. After that they appear in your list.</Notice> : null}
      {waiting || result === 'accepted' ? null : (
        <Notice tone="danger" title={problems[result] ?? 'Could not accept. Try again.'} />
      )}
      {waiting || ['accepted', 'invalid_invitation', 'session_ended'].includes(result) ? null : (
        <Button variant="outline" className="w-full" onClick={accept}>Try to accept again</Button>
      )}
    </Shell>
  );
}
