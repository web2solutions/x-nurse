import { type FormEvent, type ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { publicAccountSchema } from '@x-nurse/contracts';
import { CalendarCheck, Eye, EyeOff, Package, ShieldCheck } from 'lucide-react';
import { AuthLayout, Button, Field, Input, Logo, Progress, Separator } from '@x-nurse/ui';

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
    <Button variant="outline" className="w-full" type="button" disabled>
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12S6.6 21.7 12 21.7c5.6 0 9.3-3.9 9.3-9.4 0-.6-.1-1.1-.2-1.6H12z" /></svg>
      Continuar com Google
    </Button>
  );
}

function Password({ id, name, autoComplete, onValue }: {
  id: string;
  name: string;
  autoComplete: string;
  onValue?: (value: string) => void;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        required
        minLength={12}
        className="pr-10"
        onChange={(event) => onValue?.(event.target.value)}
      />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-subtle hover:text-foreground">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function passwordStrength(password: string): { value: number; tone: 'danger' | 'success'; label: string } {
  const length = [...password].length;
  if (length >= 12) {
    return {
      value: 100,
      tone: 'success',
      label: 'Tamanho aceito. Senhas vazadas são recusadas no servidor.',
    };
  }
  const missing = 12 - length;
  return {
    value: Math.round((length / 12) * 100),
    tone: 'danger',
    label: length === 0 ? 'Mínimo de 12 caracteres.' : `Faltam ${missing} caracteres.`,
  };
}

function deviceTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone.length > 0 ? zone : 'UTC';
}

async function postAccount(path: string, body: Record<string, string>): Promise<unknown> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-locale': 'pt' },
    body: JSON.stringify(body),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    return null;
  }
  return payload;
}

function Shell({ title, description, children, footer }: {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
}) {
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
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    const payload = await postAccount('/v1/customer/sign-in', {
      email: String(data.get('email') ?? ''),
      password: String(data.get('password') ?? ''),
    });
    const account = publicAccountSchema.safeParse(payload);
    setPending(false);
    if (!account.success) {
      setError('E-mail ou senha não confere, ou a resposta não é uma conta gravada.');
      return;
    }
    go('/confirmar', { state: account.data });
  };
  return (
    <Shell title="Entrar" description="Bem-vindo de volta." footer={<>Ainda não tem conta? <Link to="/criar-conta" className="text-primary hover:underline">Criar conta grátis</Link></>}>
      <GoogleButton />
      <div className="flex items-center gap-3 text-xs text-subtle"><Separator className="flex-1" />ou com e-mail<Separator className="flex-1" /></div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="E-mail">{(id) => <Input id={id} name="email" type="email" autoComplete="email" required />}</Field>
        <div>
          <Field label="Senha">{(id) => <Password id={id} name="password" autoComplete="current-password" />}</Field>
          <Link to="/recuperar" className="mt-2 inline-block text-xs text-primary hover:underline">Esqueci minha senha</Link>
        </div>
        {error ? <p role="alert" data-testid="form-error" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={pending}>Entrar</Button>
      </form>
    </Shell>
  );
}

export function SignUpPage() {
  const go = useNavigate();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [password, setPassword] = useState('');
  const strength = passwordStrength(password);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    const payload = await postAccount('/v1/customer/register', {
      displayName: String(data.get('displayName') ?? ''),
      email: String(data.get('email') ?? ''),
      password: String(data.get('password') ?? ''),
      timeZone: deviceTimeZone(),
    });
    const account = publicAccountSchema.safeParse(payload);
    setPending(false);
    if (!account.success) {
      setError('Não foi possível gravar a conta. Confira o e-mail e a senha.');
      return;
    }
    go('/confirmar', { state: account.data });
  };
  return (
    <Shell title="Criar conta" description="Grátis, sem cartão. Você cria seu grupo em seguida." footer={<>Já tem conta? <Link to="/entrar" className="text-primary hover:underline">Entrar</Link></>}>
      <GoogleButton />
      <div className="flex items-center gap-3 text-xs text-subtle"><Separator className="flex-1" />ou com e-mail<Separator className="flex-1" /></div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome">{(id) => <Input id={id} name="displayName" autoComplete="name" required />}</Field>
        <Field label="E-mail">{(id) => <Input id={id} name="email" type="email" autoComplete="email" required />}</Field>
        <Field label="Senha" hint="Mínimo de 12 caracteres. Frases longas são mais fortes.">
          {(id) => <Password id={id} name="password" autoComplete="new-password" onValue={setPassword} />}
        </Field>
        <Progress value={strength.value} tone={strength.tone} label={strength.label} />
        <p className="text-xs text-muted">{strength.label}</p>
        <label className="flex items-start gap-2 text-sm text-muted">
          <input type="checkbox" required className="mt-0.5 size-4 accent-[var(--color-primary)]" />
          <span>Li e aceito os <a href="#termos" className="text-primary hover:underline">termos</a> e a <a href="#privacidade" className="text-primary hover:underline">política de privacidade</a>.</span>
        </label>
        {error ? <p role="alert" data-testid="form-error" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={pending}>Criar conta</Button>
      </form>
    </Shell>
  );
}

export function ConfirmationPage() {
  const location = useLocation();
  const account = publicAccountSchema.safeParse(location.state);
  if (!account.success) {
    return (
      <Shell
        title="Confirme seu e-mail"
        description="A conta aparece aqui depois que o servidor a grava."
        footer={<Link to="/criar-conta" className="text-primary hover:underline">Criar conta</Link>}
      >
        <p role="alert" data-testid="account-error" className="text-sm text-danger">
          Não há uma conta gravada para mostrar. Um identificador fixo não é aceito.
        </p>
      </Shell>
    );
  }
  const status = account.data.status === 'confirmation_required'
    ? 'Confirmação pendente. O restante do aplicativo espera o e-mail.'
    : 'Conta encontrada.';
  return (
    <Shell
      title="Confirme seu e-mail"
      description="Estes dados vieram da conta gravada no servidor."
      footer={<Link to="/entrar" className="text-primary hover:underline">Entrar com esta conta</Link>}
    >
      <dl className="space-y-3 text-sm">
        <div>
          <dt className="text-muted">Nome</dt>
          <dd data-testid="account-name" className="font-medium">{account.data.displayName}</dd>
        </div>
        <div>
          <dt className="text-muted">E-mail</dt>
          <dd data-testid="account-email" className="font-medium">{account.data.email}</dd>
        </div>
        <div>
          <dt className="text-muted">Conta</dt>
          <dd data-testid="account-id" className="font-mono text-xs">{account.data.accountId}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted">{status}</p>
    </Shell>
  );
}

export function RecoverPage() {
  return (
    <Shell title="Recuperar senha" description="Este caminho ainda não envia e-mail." footer={<Link to="/entrar" className="text-primary hover:underline">Voltar para entrar</Link>}>
      <p className="text-sm text-muted">A recuperação de senha não finge que a mensagem foi enviada.</p>
    </Shell>
  );
}
