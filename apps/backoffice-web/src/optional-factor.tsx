import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import {
  Button, Field, Input, TypeToConfirmDialog,
} from '@x-nurse/ui';
import { useLanguage } from './language';
import { api } from './api';

/** 002/FR-028..030. Only the current session can authorize this change. */
export function OptionalFactor({ token, email }: { token: string; email: string }) {
  const { t } = useLanguage();
  const [state, setState] = useState<'closed' | 'open' | 'busy' | 'failed' | 'done'>('closed');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const title = t('Remover segundo fator', 'Remove second factor');
  const clear = () => {
    setPassword('');
    setCode('');
  };
  const remove = async (typed: string) => {
    setState('busy');
    clear();
    try {
      await api.adminRemoveFactor(token, { email: typed, password, code });
      setState('done');
    } catch {
      setState('failed');
    }
  };
  if (state === 'done') {
    return (
      <span role="status" className="max-w-52 text-xs">
        {t(
          'Segundo fator removido. As outras sessões foram encerradas.',
          'Second factor removed. Your other sessions have ended.',
        )}
      </span>
    );
  }
  return (
    <>
      <Button variant="ghost" size="icon" title={title} aria-label={title} onClick={() => setState('open')}>
        <ShieldCheck aria-hidden />
      </Button>
      <TypeToConfirmDialog
        open={state !== 'closed'}
        target={email}
        title={title}
        description={t(
          'O acesso passará a exigir apenas a senha. As outras sessões serão encerradas.',
          'Sign-in will require just your password. Your other sessions will end.',
        )}
        confirmLabel={t('Confirmar remoção', 'Confirm removal')}
        busy={state === 'busy' || !password || !/^\d{6}$/u.test(code)}
        onConfirm={(typed) => { void remove(typed); }}
        onCancel={() => {
          if (state !== 'busy') {
            clear();
            setState('closed');
          }
        }}
      >
        <Field label={t('Senha atual', 'Current password')}>
          {(id) => <Input id={id} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />}
        </Field>
        <Field label={t('Código do autenticador', 'Authenticator code')}>
          {(id) => <Input id={id} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value)} />}
        </Field>
        {state === 'failed' ? (
          <p role="alert" className="text-sm text-destructive">
            {t(
              'Confira a senha e tente de novo com um código novo.',
              'Check your password and try again with a fresh code.',
            )}
          </p>
        ) : null}
      </TypeToConfirmDialog>
    </>
  );
}
