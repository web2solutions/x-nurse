import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { KeyRound, ShieldAlert } from 'lucide-react';
import {
  AuthLayout, Button, Field, Input, Logo, buttonVariants,
} from '@x-nurse/ui';
import { ApiFailure } from '@x-nurse/contracts';
import { api } from '../api';

/** Portuguese text of an invite refusal. */
export function inviteFailure(failure: unknown): string {
  if (failure instanceof ApiFailure) {
    if (failure.code === 'password_breached') {
      return 'Esta senha aparece em vazamentos conhecidos. Escolha outra.';
    }
    if (failure.code === 'validation_failed' && failure.fields.includes('password')) {
      return 'A senha precisa ter de 12 a 128 caracteres.';
    }
    if (failure.code === 'rate_limited') {
      return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
    }
    if (failure.code === 'invalid_token' || failure.code === 'validation_failed') {
      return 'Este convite expirou ou já foi usado. Peça um novo convite ao super admin.';
    }
  }
  return 'Não foi possível concluir agora. Tente de novo em instantes.';
}

/**
 * The invite link of 003/FR-004: the invited operator sets a password once, then signs in and
 * enrolls the second factor where the role requires it. The token travels in the URL fragment,
 * so it never reaches a server log or the Referer header.
 */
export function AcceptInvitePage() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [error, setError] = useState<string | null>(token ? null : inviteFailure(new ApiFailure(400, 'invalid_token', [])));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    if (password !== String(form.get('repeat') ?? '')) {
      setError('As duas senhas não são iguais.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.acceptOperatorInvite(token, password);
      window.history.replaceState(null, '', window.location.pathname);
      setDone(true);
    } catch (failure) {
      setError(inviteFailure(failure));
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
            Acesso restrito a operadores
          </p>
          <p className="text-sm text-muted">O convite vale uma vez. Depois de definir a senha, entre e ative o segundo fator se o seu papel pedir.</p>
        </div>
      )}
    >
      <h1 className="text-2xl font-semibold tracking-tight">{done ? 'Senha definida' : 'Aceite o convite'}</h1>
      {done ? (
        <div className="mt-6 space-y-4" data-testid="invite-accepted">
          <p className="text-sm text-muted">Sua conta de operador está pronta. Entre com seu e-mail e a nova senha.</p>
          <Link to="/entrar" className={buttonVariants({ className: 'w-full' })}>Ir para a entrada</Link>
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">Defina a senha da sua conta de operador.</p>
          <form onSubmit={submit} className="mt-8 space-y-4">
            <Field label="Nova senha" hint="De 12 a 128 caracteres.">
              {(id) => <Input id={id} name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />}
            </Field>
            <Field label="Repita a senha">
              {(id) => <Input id={id} name="repeat" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />}
            </Field>
            <Button type="submit" className="w-full" disabled={busy || !token}>
              <KeyRound /> Definir senha
            </Button>
            {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
          </form>
        </>
      )}
    </AuthLayout>
  );
}
