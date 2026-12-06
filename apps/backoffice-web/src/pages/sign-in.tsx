import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react';
import { AuthLayout, Button, Field, Input, Logo } from '@x-nurse/ui';

export function OfficeSignIn() {
  const go = useNavigate();
  const [step, setStep] = useState<'password' | 'totp'>('password');
  const submit = (e: FormEvent) => { e.preventDefault(); if (step === 'password') setStep('totp'); else go('/painel'); };
  return (
    <AuthLayout
      brand={<Logo suffix="backoffice" />}
      aside={(
        <div className="max-w-md space-y-4">
          <p className="flex items-center gap-2 text-sm font-medium text-accent"><ShieldAlert className="size-4" aria-hidden />Acesso restrito a operadores</p>
          <p className="text-sm text-muted">Toda ação fica registrada na auditoria com operador, horário e motivo. Revelar dado de saúde exige motivo e expira sozinho.</p>
        </div>
      )}
    >
      <h1 className="text-2xl font-semibold tracking-tight">{step === 'password' ? 'Entrar no backoffice' : 'Verificação em duas etapas'}</h1>
      <p className="mt-1 text-sm text-muted">{step === 'password' ? 'Use sua conta de operador.' : 'Digite o código de 6 dígitos do seu app autenticador.'}</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        {step === 'password' ? (
          <>
            <Field label="E-mail">{(id) => <Input id={id} type="email" autoComplete="username" required defaultValue="marta@x-nurse.test" />}</Field>
            <Field label="Senha">{(id) => <Input id={id} type="password" autoComplete="current-password" required minLength={12} defaultValue="exemplo-de-senha" />}</Field>
            <Button type="submit" className="w-full"><KeyRound /> Continuar</Button>
          </>
        ) : (
          <>
            <Field label="Código">{(id) => <Input id={id} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required defaultValue="482913" className="text-center font-mono text-2xl tracking-[0.5em]" />}</Field>
            <Button type="submit" className="w-full"><ShieldCheck /> Verificar</Button>
            <Button variant="ghost" className="w-full" onClick={() => setStep('password')}>Voltar</Button>
          </>
        )}
      </form>
    </AuthLayout>
  );
}
