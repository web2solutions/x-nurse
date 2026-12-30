// 047: the device checks the person and signs a question of the panel. The face never comes here.
const at = <T extends Element>(name: string) => document.querySelector<T>(name);
const words = at<HTMLElement>('.refusal');
const say = (text: string) => { if (words) words.textContent = text; };

const text = (value: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(value)))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const bytes = (value: string): Uint8Array<ArrayBuffer> => (
  Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (each) => each.charCodeAt(0)));

type Reply = { ok: boolean; message: string; question?: string; known?: string[]; email?: string };

async function post(address: string, fields: Record<string, string>): Promise<Reply> {
  const answer = await fetch(address, { method: 'POST', body: new URLSearchParams(fields) });
  return answer.headers.get('content-type')?.startsWith('application/json')
    ? answer.json() as Promise<Reply>
    : { ok: false, message: answer.status === 429 ? 'Muitos pedidos. Espere um minuto.' : 'O painel não respondeu. Tente de novo.' };
}

function reason(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError') return 'O aparelho não confirmou quem você é. Tente de novo, ou use a senha.';
  if (name === 'InvalidStateError') return 'Este aparelho já está cadastrado.';
  return 'Este aparelho não conseguiu fazer isso. Use a senha.';
}

/** One press at a time, with the reason of what failed in the place that a reader hears. */
async function during(button: HTMLButtonElement, work: () => Promise<void>): Promise<void> {
  if (button.disabled) return;
  button.setAttribute('disabled', '');
  say('');
  await work().catch((error: unknown) => say(reason(error)));
  button.removeAttribute('disabled');
}

async function enter(): Promise<void> {
  const asked = await post('/entrar/pergunta', {});
  if (!asked.ok || !asked.question) {
    say(asked.message);
    return;
  }
  const found = await navigator.credentials.get({
    publicKey: { challenge: bytes(asked.question), userVerification: 'required', timeout: 120_000 },
  }) as PublicKeyCredential | null;
  if (!found) return;
  const answer = found.response as AuthenticatorAssertionResponse;
  const told = await post('/entrar/rosto', {
    id: found.id,
    cliente: text(answer.clientDataJSON),
    dados: text(answer.authenticatorData),
    assinatura: text(answer.signature),
  });
  // The part after `#` is the screen that was asked for.
  if (told.ok) {
    window.history.replaceState(null, '', `/${window.location.hash}`);
    window.location.reload();
  } else say(told.message);
}

async function add(form: HTMLFormElement): Promise<void> {
  const fields = new FormData(form);
  const field = (name: string) => String(fields.get(name) ?? '');
  const asked = await post('/conta/aparelho/pergunta', { senha: field('senha'), codigo: field('codigo') });
  if (!asked.ok || !asked.question) {
    say(asked.message);
    return;
  }
  const made = await navigator.credentials.create({
    publicKey: {
      challenge: bytes(asked.question),
      rp: { name: 'Painel X-Nurse' },
      // One owner, so one name: a device that registers again replaces its own key.
      user: { id: new TextEncoder().encode('x-nurse-painel'), name: asked.email ?? '', displayName: 'Painel X-Nurse' },
      pubKeyCredParams: [-7, -8, -257].map((alg) => ({ type: 'public-key' as const, alg })),
      excludeCredentials: (asked.known ?? []).map((id) => ({ type: 'public-key' as const, id: bytes(id) })),
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      attestation: 'none',
      timeout: 120_000,
    },
  }) as PublicKeyCredential | null;
  if (!made) return;
  const answer = made.response as AuthenticatorAttestationResponse;
  const key = answer.getPublicKey();
  if (!key) {
    say('Este aparelho usa uma chave que o painel não conhece.');
    return;
  }
  const told = await post('/conta/aparelho', {
    id: made.id,
    nome: field('nome'),
    cliente: text(answer.clientDataJSON),
    dados: text(answer.getAuthenticatorData()),
    chave: text(key),
  });
  if (told.ok) window.location.replace('/conta');
  else say(told.message);
}

// Without the means to ask a device, only the password is on the page (AC-001.3).
if ('PublicKeyCredential' in window && 'credentials' in navigator) {
  document.querySelectorAll<HTMLElement>('[data-aparelho]').forEach((part) => part.removeAttribute('hidden'));
  const button = at<HTMLButtonElement>('#rosto');
  button?.addEventListener('click', () => { during(button, enter); });
  const form = at<HTMLFormElement>('#cadastrar');
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    during(form.querySelector('button')!, () => add(form));
  });
}

export {};
