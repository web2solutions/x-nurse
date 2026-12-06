import { type FormEvent, type ReactNode, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { CalendarCheck, Eye, EyeOff, Lock, MailCheck, Package, ShieldCheck } from 'lucide-react';
import { AuthLayout, Button, Field, Input, Logo, Separator } from '@x-nurse/ui';
import { SystemStatus } from '../system-status';

function Aside() {
  const items = [
    [<Package key="i" />, 'Estoque com validade e quanto resta em cada frasco'],
    [<CalendarCheck key="i" />, 'Agenda de doses do grupo, com lembretes'],
    [<ShieldCheck key="i" />, 'Dados de saúde cifrados por grupo'],
  ] as const;
  return (
    <div className="max-w-md space-y-6">
      <p className="text-3xl font-semibold leading-tight tracking-tight">Organize o protocolo do seu grupo <span className="text-primary">sem planilha.</span></p>
      <ul className="space-y-3">
        {items.map(([icon, text]) => <li key={text} className="flex items-center gap-3 text-sm text-muted"><span className="rounded-md bg-primary/10 p-1.5 text-primary [&_svg]:size-4">{icon}</span>{text}</li>)}
      </ul>
    </div>
  );
}

function GoogleButton() {
  return (
    <Button variant="outline" className="w-full">
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12S6.6 21.7 12 21.7c5.6 0 9.3-3.9 9.3-9.4 0-.6-.1-1.1-.2-1.6H12z" /></svg>
      Continuar com Google
    </Button>
  );
}

function Password({ id, autoComplete }: { id: string; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} required minLength={12} className="pr-10" />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-subtle hover:text-foreground">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function Shell({ title, description, children, footer }: { title: string; description: string; children: ReactNode; footer: ReactNode }) {
  return (
    <AuthLayout brand={<Logo />} aside={<Aside />}>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted">{description}</p>
      <div className="mt-8 space-y-5">{children}</div>
      <p className="mt-8 text-center text-sm text-muted">{footer}</p>
    </AuthLayout>
  );
}

export function SignInPage() {
  const go = useNavigate();
  const submit = (e: FormEvent) => { e.preventDefault(); go('/hoje'); };
  return (
    <Shell title="Entrar" description="Bem-vindo de volta." footer={<>Ainda não tem conta? <Link to="/criar-conta" className="text-primary hover:underline">Criar conta grátis</Link></>}>
      <GoogleButton />
      <div className="flex items-center gap-3 text-xs text-subtle"><Separator className="flex-1" />ou com e-mail<Separator className="flex-1" /></div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="E-mail">{(id) => <Input id={id} type="email" autoComplete="email" required defaultValue="ana@exemplo.com" />}</Field>
        <div>
          <Field label="Senha">{(id) => <Password id={id} autoComplete="current-password" />}</Field>
          <Link to="/recuperar" className="mt-2 inline-block text-xs text-primary hover:underline">Esqueci minha senha</Link>
        </div>
        <Button type="submit" className="w-full">Entrar</Button>
      </form>
      <SystemStatus />
    </Shell>
  );
}

export function SignUpPage() {
  const go = useNavigate();
  const submit = (e: FormEvent) => { e.preventDefault(); go('/hoje'); };
  return (
    <Shell title="Criar conta" description="Grátis, sem cartão. Você cria seu grupo em seguida." footer={<>Já tem conta? <Link to="/entrar" className="text-primary hover:underline">Entrar</Link></>}>
      <GoogleButton />
      <div className="flex items-center gap-3 text-xs text-subtle"><Separator className="flex-1" />ou com e-mail<Separator className="flex-1" /></div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome">{(id) => <Input id={id} autoComplete="name" required />}</Field>
        <Field label="E-mail">{(id) => <Input id={id} type="email" autoComplete="email" required />}</Field>
        <Field label="Senha" hint="Mínimo de 12 caracteres. Frases longas são mais fortes.">{(id) => <Password id={id} autoComplete="new-password" />}</Field>
        <label className="flex items-start gap-2 text-sm text-muted">
          <input type="checkbox" required className="mt-0.5 size-4 accent-[var(--color-primary)]" />
          <span>Li e aceito os <a href="#termos" className="text-primary hover:underline">termos</a> e a <a href="#privacidade" className="text-primary hover:underline">política de privacidade</a>.</span>
        </label>
        <Button type="submit" className="w-full">Criar conta</Button>
      </form>
    </Shell>
  );
}

export function RecoverPage() {
  const [sent, setSent] = useState(false);
  return (
    <Shell title="Recuperar senha" description="Enviamos um link para redefinir a senha." footer={<Link to="/entrar" className="text-primary hover:underline">Voltar para entrar</Link>}>
      {sent ? (
        <div className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm">
          <p className="flex items-center gap-2 font-medium text-success"><MailCheck className="size-4" aria-hidden />Verifique seu e-mail</p>
          <p className="mt-1 text-muted">Se existir uma conta com este e-mail, o link chega em alguns minutos.</p>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); setSent(true); }} className="space-y-4">
          <Field label="E-mail">{(id) => <Input id={id} type="email" autoComplete="email" required />}</Field>
          <Button type="submit" className="w-full"><Lock /> Enviar link</Button>
        </form>
      )}
    </Shell>
  );
}
