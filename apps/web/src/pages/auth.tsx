import {
  type FormEvent, type ReactNode, useEffect, useRef, useState,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  CalendarCheck, Loader2, MailCheck, Package, ShieldCheck,
} from 'lucide-react';
import {
  AuthLayout, Button, Field, Logo, MaskedInput,
} from '@x-nurse/ui';
import { ApiFailure } from '@x-nurse/contracts';
import { api } from '../api';
import { BrandArt } from '../art';
import { devLogin } from '../dev-login';
import { Password, PasswordStrengthMeter } from '../password';
import { useSession } from '../session';
import { GoogleSignIn } from '../google-sign-in';
import { SystemStatus } from '../system-status';
import ReturnPath from '../return-path';

/** Brand block of the split auth screen: logo plus the lab composition that fills the
 * left panel. */
function AuthBrand() {
  return (
    <>
      <Logo />
      <BrandArt className="mt-14 hidden max-w-md lg:block" />
    </>
  );
}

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

export function Shell({
  title, description, children, footer, aside = <Aside />,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <AuthLayout brand={<AuthBrand />} aside={aside}>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted">{description}</p>
      <div className="mt-8 space-y-5">{children}</div>
      <p className="mt-8 text-center text-sm text-muted">{footer}</p>
    </AuthLayout>
  );
}

export function Notice({ tone, title, children }: { tone: 'success' | 'danger'; title: string; children?: ReactNode }) {
  const color = tone === 'success' ? 'border-success/30 bg-success/10 text-success' : 'border-danger/30 bg-danger/10 text-danger';
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`rounded-lg border p-4 text-sm ${color}`}>
      <p className="flex items-center gap-2 font-medium"><MailCheck className="size-4" aria-hidden />{title}</p>
      {children ? <p className="mt-1 text-muted">{children}</p> : null}
    </div>
  );
}

export const field = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');

const returnStorage = 'xn_retorno';

function rememberReturn(value: string): void {
  if (value !== ReturnPath.home) {
    // localStorage survives the confirmation link opened in another tab (005/AC-006.1).
    localStorage.setItem(returnStorage, value);
  }
}

function rememberedReturn(search: string, stateFrom?: string): string {
  const fromQuery = ReturnPath.fromSearch(search);
  const stored = localStorage.getItem(returnStorage);
  return ReturnPath.safe(fromQuery ?? stateFrom ?? stored);
}

function forgetReturn(): void {
  localStorage.removeItem(returnStorage);
}

export function SignInPage() {
  const go = useNavigate();
  const location = useLocation() as { search: string; state: { from?: string } | null };
  const destination = rememberedReturn(location.search, location.state?.from);
  const { signIn, signInWithGoogle } = useSession();
  useEffect(() => {
    rememberReturn(destination);
  }, [destination]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const login = devLogin('customer');
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn({ email: field(e.currentTarget, 'email'), password: field(e.currentTarget, 'password') });
      forgetReturn();
      go(destination, { replace: true });
    } catch (failure) {
      const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
      const messages: Record<string, string> = {
        confirmation_required: 'Confirme seu e-mail antes de entrar. Enviamos um novo link.',
        invalid_credentials: 'E-mail ou senha incorretos.',
        rate_limited: 'Muitas tentativas. Aguarde 15 minutos e tente de novo.',
      };
      setError(messages[code] ?? 'Não foi possível entrar. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell title="Entrar" description="Bem-vindo de volta." footer={<>Ainda não tem conta? <Link to={destination === ReturnPath.home ? '/criar-conta' : `/criar-conta?retorno=${encodeURIComponent(destination)}`} className="text-primary hover:underline">Criar conta grátis</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="E-mail">{(id) => <MaskedInput mask="email" id={id} name="email" required maxLength={254} defaultValue={login?.email} />}</Field>
        <Field label="Senha">{(id) => <Password id={id} autoComplete="current-password" defaultValue={login?.password} />}</Field>
        {login ? <p className="text-xs text-muted">A conta de demonstração já está preenchida.</p> : null}
        {error ? <Notice tone="danger" title={error} /> : null}
        <Button type="submit" className="w-full" disabled={busy}>Entrar</Button>
        <GoogleSignIn
          disabled={busy}
          onError={() => setError('Não foi possível entrar com o Google. Tente de novo.')}
          onToken={(idToken) => {
            setBusy(true);
            setError(null);
            void signInWithGoogle({
              idToken,
              timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            }).then(() => {
              forgetReturn();
              go(destination, { replace: true });
            }, (failure: unknown) => {
              const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
              setError(code === 'rate_limited'
                ? 'Muitas tentativas. Aguarde 15 minutos e tente de novo.'
                : 'Não foi possível entrar com o Google. Tente de novo.');
            }).finally(() => setBusy(false));
          }}
        />
        <p className="text-center text-sm"><Link to="/esqueci-a-senha" className="text-primary hover:underline">Esqueci minha senha</Link></p>
      </form>
      <SystemStatus />
    </Shell>
  );
}

/** The affiliate code of the link, when it could name one (001/FR-037). */
function referralFrom(search: string): string | null {
  const code = (new URLSearchParams(search).get('ref') ?? '').trim().toLowerCase();
  return /^[a-z0-9]+(-[a-z0-9]+)*$/u.test(code) && code.length >= 3 && code.length <= 32 ? code : null;
}

export function SignUpPage() {
  const { search } = useLocation();
  const destination = rememberedReturn(search);
  useEffect(() => {
    rememberReturn(destination);
  }, [destination]);
  const [referral] = useState(() => referralFrom(search));
  const clicked = useRef(false);
  // AC-037.1: opening the link records one click for the affiliate. A failure never blocks
  // sign-up; the API answers the same whether or not the code exists.
  useEffect(() => {
    // 005/FR-014: the site's affiliate landing already recorded the click; a direct
    // /criar-conta?ref= visit (an old shared link) still records it here.
    const viaLanding = new URLSearchParams(search).get('via') === 'convite';
    if (referral && !viaLanding && !clicked.current) {
      clicked.current = true;
      api.recordAffiliateClick(referral).catch(() => {});
    }
  }, [referral]);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState('');
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.signUp({
        email: field(e.currentTarget, 'email'),
        password: field(e.currentTarget, 'password'),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...(referral ? { ref: referral } : {}),
      });
      rememberReturn(destination);
      setSent(true);
    } catch (failure) {
      const fields = failure instanceof ApiFailure ? failure.fields : [];
      const code = failure instanceof ApiFailure ? failure.code : '';
      let message = 'Não foi possível criar a conta. Tente de novo.';
      if (code === 'rate_limited') {
        message = 'Muitas tentativas. Aguarde 15 minutos e tente de novo.';
      } else if (code === 'password_breached') {
        message = 'Esta senha é muito comum. Escolha uma frase longa e única.';
      } else if (fields.includes('password')) {
        message = 'A senha precisa ter de 12 a 128 caracteres.';
      } else if (fields.includes('email')) {
        message = 'Informe um e-mail válido.';
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell title="Criar conta" description="Grátis, sem cartão. Você cria seu grupo em seguida." footer={<>Já tem conta? <Link to={destination === ReturnPath.home ? '/entrar' : ReturnPath.entrar(destination)} className="text-primary hover:underline">Entrar</Link></>}>
      {sent ? (
        <Notice tone="success" title="Verifique seu e-mail">Enviamos um link de confirmação. Ele vale por 24 horas.</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {referral ? (
            <p data-testid="referral-note" className="rounded-lg border border-border bg-card p-3 text-sm text-muted">
              Você chegou pelo convite <span className="font-mono text-foreground">{referral}</span>.
            </p>
          ) : null}
          <Field label="E-mail">{(id) => <MaskedInput mask="email" id={id} name="email" required maxLength={254} />}</Field>
          <Field label="Senha" hint="De 12 a 128 caracteres. Frases longas são mais fortes.">{(id) => <Password id={id} autoComplete="new-password" onChange={(e) => setPassword(e.currentTarget.value)} />}</Field>
          <PasswordStrengthMeter password={password} />
          <label className="flex items-start gap-2 text-sm text-muted">
            <input type="checkbox" required className="mt-0.5 size-4 accent-[var(--color-primary)]" />
            <span>Li e aceito os termos e a política de privacidade.</span>
          </label>
          {error ? <Notice tone="danger" title={error} /> : null}
          <Button type="submit" className="w-full" disabled={busy}>Criar conta</Button>
        </form>
      )}
    </Shell>
  );
}

/** Asks for a recovery link (002/FR-004). The success text is the same for unknown addresses. */
export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.forgotPassword({ email: field(e.currentTarget, 'email') });
      setSent(true);
    } catch (failure) {
      setError(failure instanceof ApiFailure && failure.code === 'rate_limited'
        ? 'Muitas tentativas. Aguarde 15 minutos e tente de novo.'
        : 'Não foi possível enviar o link. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell title="Recuperar senha" description="Enviaremos um link para o seu e-mail." footer={<>Lembrou a senha? <Link to="/entrar" className="text-primary hover:underline">Entrar</Link></>}>
      {sent ? (
        <Notice tone="success" title="Verifique seu e-mail">Se este e-mail tiver uma conta, enviamos um link para definir uma nova senha. Ele vale por 1 hora.</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="E-mail">{(id) => <MaskedInput mask="email" id={id} name="email" required maxLength={254} />}</Field>
          {error ? <Notice tone="danger" title={error} /> : null}
          <Button type="submit" className="w-full" disabled={busy}>Enviar link</Button>
        </form>
      )}
    </Shell>
  );
}

/**
 * Opens the link from the recovery e-mail and sets the new password. The token travels in the
 * fragment, never to a server log; after the reset every previous session is over (002/FR-030)
 * and the account receives the notice of 002/FR-028.
 */
export function ResetPasswordPage() {
  const [token] = useState(() => {
    const value = window.location.hash.slice(1);
    window.history.replaceState(null, '', window.location.pathname);
    return value;
  });
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState('');
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.resetPassword({ token, password: field(e.currentTarget, 'password') });
      setDone(true);
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.code === 'invalid_token') {
        setError('invalid_token');
      } else if (failure instanceof ApiFailure && failure.code === 'rate_limited') {
        setError('Muitas tentativas. Aguarde 15 minutos e tente de novo.');
      } else if (failure instanceof ApiFailure && failure.code === 'password_breached') {
        setError('Esta senha é muito comum. Escolha uma frase longa e única.');
      } else if (failure instanceof ApiFailure && failure.fields.includes('password')) {
        setError('A senha precisa ter de 12 a 128 caracteres.');
      } else {
        setError('Não foi possível alterar a senha. Tente de novo.');
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell title="Definir nova senha" description="Escolha uma senha nova para a sua conta." footer={<Link to="/entrar" className="text-primary hover:underline">Ir para entrar</Link>}>
      {done ? (
        <Notice tone="success" title="Senha alterada">Suas sessões anteriores terminaram. Entre com a nova senha.</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Nova senha" hint="De 12 a 128 caracteres. Frases longas são mais fortes.">{(id) => <Password id={id} autoComplete="new-password" onChange={(e) => setPassword(e.currentTarget.value)} />}</Field>
          <PasswordStrengthMeter password={password} />
          {error === 'invalid_token' ? (
            <Notice tone="danger" title="Link inválido ou expirado">Peça um novo link em <Link to="/esqueci-a-senha" className="underline">recuperar senha</Link>.</Notice>
          ) : null}
          {error && error !== 'invalid_token' ? <Notice tone="danger" title={error} /> : null}
          <Button type="submit" className="w-full" disabled={busy}>Alterar senha</Button>
        </form>
      )}
    </Shell>
  );
}

/** Opens the link from the confirmation e-mail. The token travels in the fragment,
 * never to a server log. */
export function ConfirmEmailChangePage() {
  const [result, setResult] = useState<'checking' | 'changed' | 'rejected' | 'limited'>('checking');
  const started = useRef(false);
  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    const token = window.location.hash.slice(1);
    window.history.replaceState(null, '', window.location.pathname);
    api.confirmEmailChange(token).then(() => setResult('changed'), (failure: unknown) => {
      setResult(failure instanceof ApiFailure && failure.code === 'rate_limited' ? 'limited' : 'rejected');
    });
  }, []);
  return (
    <Shell title="Confirmar novo e-mail" description="O endereço novo só vale depois deste passo." footer={<Link to="/entrar" className="text-primary hover:underline">Ir para entrar</Link>}>
      {result === 'checking' ? (
        <p role="status" className="flex items-center gap-2 text-sm text-subtle">
          <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
          Confirmando…
        </p>
      ) : null}
      {result === 'changed' ? <Notice tone="success" title="E-mail alterado">Entre com o endereço novo.</Notice> : null}
      {result === 'limited' ? <Notice tone="danger" title="Muitas tentativas. Aguarde 15 minutos e tente de novo." /> : null}
      {result === 'rejected' ? <Notice tone="danger" title="Link inválido ou expirado">Peça a troca de e-mail de novo nas configurações.</Notice> : null}
    </Shell>
  );
}

export function ConfirmPage() {
  const [result, setResult] = useState<'checking' | 'confirmed' | 'rejected' | 'limited'>('checking');
  const started = useRef(false);
  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    const token = window.location.hash.slice(1);
    window.history.replaceState(null, '', window.location.pathname);
    api.confirm(token).then(() => setResult('confirmed'), (failure: unknown) => {
      setResult(failure instanceof ApiFailure && failure.code === 'rate_limited' ? 'limited' : 'rejected');
    });
  }, []);
  const destination = rememberedReturn('');
  const entrar = destination === ReturnPath.home ? '/entrar' : ReturnPath.entrar(destination);
  return (
    <Shell title="Confirmar e-mail" description="Último passo antes de entrar." footer={<Link to={entrar} className="text-primary hover:underline">Ir para entrar</Link>}>
      {result === 'checking' ? (
        <p role="status" className="flex items-center gap-2 text-sm text-subtle">
          <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
          Confirmando…
        </p>
      ) : null}
      {result === 'confirmed' ? <Notice tone="success" title="E-mail confirmado">Agora você já pode entrar.</Notice> : null}
      {result === 'limited' ? <Notice tone="danger" title="Muitas tentativas. Aguarde 15 minutos e tente de novo." /> : null}
      {result === 'rejected' ? <Notice tone="danger" title="Link inválido ou expirado">Entre com seu e-mail e senha para receber um novo link.</Notice> : null}
    </Shell>
  );
}

/**
 * The account confirms a deletion support recorded (003/FR-013). The link only opens this page;
 * nothing is confirmed until the person presses the button, so a mail scanner that follows the
 * link confirms nothing. The preview names the target: the account, or one member of the group
 * (XNU-153). Support completes the deletion afterwards.
 */
export function DeletionConfirmPage() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [member, setMember] = useState<string | null>(null);
  const [result, setResult] = useState<'idle' | 'sending' | 'confirmed' | 'rejected' | 'limited'>('idle');
  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname);
    api.previewDeletion(token).then(
      (preview) => { setMember(preview.kind === 'member' ? preview.target : null); },
      () => { setMember(null); },
    );
  }, [token]);
  const confirm = () => {
    setResult('sending');
    api.confirmDeletion(token).then(() => setResult('confirmed'), (failure: unknown) => {
      setResult(failure instanceof ApiFailure && failure.code === 'rate_limited' ? 'limited' : 'rejected');
    });
  };
  return (
    <Shell
      title={member ? `Excluir membro ${member}` : 'Excluir sua conta'}
      description={member ? `O suporte registrou um pedido para excluir o membro ${member} do seu grupo.` : 'O suporte registrou um pedido para excluir sua conta.'}
      footer={<Link to="/entrar" className="text-primary hover:underline">Ir para entrar</Link>}
    >
      {result === 'idle' || result === 'sending' ? (
        <>
          <p className="text-sm text-muted">
            {member
              ? 'Se foi você quem pediu, confirme abaixo. Depois disso o suporte conclui a exclusão do membro, que não pode ser desfeita. Se você não pediu, feche esta página: nada será excluído.'
              : 'Se foi você quem pediu, confirme abaixo. Depois disso o suporte conclui a exclusão, que não pode ser desfeita. Se você não pediu, feche esta página: nada será excluído.'}
          </p>
          <Button variant="destructive" className="w-full" disabled={result === 'sending' || token === ''} onClick={confirm}>
            {member ? `Confirmar exclusão de ${member}` : 'Confirmar exclusão da conta'}
          </Button>
        </>
      ) : null}
      {result === 'confirmed' ? <Notice tone="success" title="Pedido confirmado">{member ? `O suporte vai concluir a exclusão de ${member}.` : 'O suporte vai concluir a exclusão da sua conta.'}</Notice> : null}
      {result === 'limited' ? <Notice tone="danger" title="Muitas tentativas. Aguarde 15 minutos e tente de novo." /> : null}
      {result === 'rejected' ? <Notice tone="danger" title="Link inválido ou expirado">Peça ao suporte um novo pedido de exclusão.</Notice> : null}
    </Shell>
  );
}
