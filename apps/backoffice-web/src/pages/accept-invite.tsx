import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { KeyRound, ShieldAlert } from 'lucide-react';
import {
  AuthLayout, Button, Field, Input, Logo, buttonVariants,
} from '@x-nurse/ui';
import { ApiFailure } from '@x-nurse/contracts';
import { api } from '../api';
import { LanguageSwitch, useLanguage } from '../language';
import { useConfirmWrite } from '../confirm-write';

/** Localized text of an invite refusal. */
export function inviteFailure(
  failure: unknown,
  t: (pt: string, en: string) => string = (pt) => pt,
): string {
  if (failure instanceof ApiFailure) {
    if (failure.code === 'password_breached') {
      return t('Esta senha aparece em vazamentos conhecidos. Escolha outra.', 'This password appears in known breaches. Choose another one.');
    }
    if (failure.code === 'validation_failed' && failure.fields.includes('password')) {
      return t('A senha precisa ter de 12 a 128 caracteres.', 'Your password must be 12 to 128 characters long.');
    }
    if (failure.code === 'rate_limited') {
      return t('Muitas tentativas. Espere alguns minutos e tente de novo.', 'Too many attempts. Wait a few minutes and try again.');
    }
    if (failure.code === 'invalid_token' || failure.code === 'validation_failed') {
      return t('Este convite expirou ou já foi usado. Peça um novo convite ao super admin.', 'This invitation has expired or has already been used. Ask the super admin for a new one.');
    }
  }
  return t('Não foi possível concluir agora. Tente de novo em instantes.', 'Could not finish. Try again in a moment.');
}

/**
 * The invite link of 003/FR-004: the invited operator sets a password once, then signs in and
 * enrolls the second factor where the role requires it. The token travels in the URL fragment,
 * so it never reaches a server log or the Referer header.
 */
export function AcceptInvitePage() {
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [token] = useState(() => window.location.hash.slice(1));
  const [error, setError] = useState<unknown>(token ? null : new ApiFailure(400, 'invalid_token', []));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    if (password !== String(form.get('repeat') ?? '')) {
      setError('mismatch');
      return;
    }
    if (!await confirmWrite(t('Definir senha?', 'Set password?'), t('Conta de operador', 'Operator account'))) return;
    setBusy(true);
    setError(null);
    try {
      await api.acceptOperatorInvite(token, password);
      window.history.replaceState(null, '', window.location.pathname);
      setDone(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      brand={<Logo suffix="backoffice" />}
      aside={(
        <div className="max-w-md space-y-4">
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <ShieldAlert className="size-4" aria-hidden />
            {t('Acesso restrito a operadores', 'Operator access only')}
          </p>
          <p className="text-sm text-muted">{t('O convite vale uma vez. Depois de definir a senha, entre e ative o segundo fator se o seu papel pedir.', 'This invitation works once. After setting your password, sign in and enable two-factor authentication if your role requires it.')}</p>
        </div>
      )}
    >
      {writeDialog}
      <LanguageSwitch />
      <h1 className="text-2xl font-semibold tracking-tight">{done ? t('Senha definida', 'Password set') : t('Aceite o convite', 'Accept invitation')}</h1>
      {done ? (
        <div className="mt-6 space-y-4" data-testid="invite-accepted">
          <p className="text-sm text-muted">{t('Sua conta de operador está pronta. Entre com seu e-mail e a nova senha.', 'Your operator account is ready. Sign in with your email and new password.')}</p>
          <Link to="/entrar" className={buttonVariants({ className: 'w-full' })}>{t('Ir para a entrada', 'Go to sign-in')}</Link>
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">{t('Defina a senha da sua conta de operador.', 'Set your operator account password.')}</p>
          <form onSubmit={submit} className="mt-8 space-y-4">
            <Field label={t('Nova senha', 'New password')} hint={t('De 12 a 128 caracteres.', '12 to 128 characters.')}>
              {(id) => <Input id={id} name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />}
            </Field>
            <Field label={t('Repita a senha', 'Repeat password')}>
              {(id) => <Input id={id} name="repeat" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />}
            </Field>
            <Button type="submit" className="w-full" disabled={busy || !token}>
              <KeyRound /> {t('Definir senha', 'Set password')}
            </Button>
            {error !== null ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error === 'mismatch' ? t('As duas senhas não são iguais.', 'The passwords do not match.') : inviteFailure(error, t)}</p> : null}
          </form>
        </>
      )}
    </AuthLayout>
  );
}
