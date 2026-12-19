import { type InputHTMLAttributes, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input, Progress } from '@x-nurse/ui';

/** Password field with a show/hide toggle, shared by the auth screens and the settings
 *  password form. */
export function Password({
  id, autoComplete, ...control
}: {
  id: string;
  autoComplete: string;
} & Pick<InputHTMLAttributes<HTMLInputElement>, 'aria-describedby' | 'aria-invalid' | 'defaultValue' | 'name' | 'onChange'>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        name="password"
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        required
        minLength={12}
        maxLength={128}
        className="pr-10"
        {...control}
      />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-subtle hover:text-foreground">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

/**
 * Live strength indicator of 002/FR-027. Length is the only signal — the spec sets no
 * composition rules — so the meter mirrors the field hint "frases longas são mais fortes".
 * It informs while the person types and never blocks submission.
 */
export function passwordStrength(password: string): { label: string; tone: 'danger' | 'accent' | 'success'; value: number } {
  const { length } = [...password];
  if (length < 12) return { label: 'Fraca', tone: 'danger', value: 33 };
  if (length < 20) return { label: 'Boa', tone: 'accent', value: 66 };
  return { label: 'Forte', tone: 'success', value: 100 };
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  if (password.length === 0) {
    return null;
  }
  const strength = passwordStrength(password);
  return (
    <div aria-live="polite">
      <Progress value={strength.value} tone={strength.tone} label="Força da senha" />
      <p className="mt-1 text-xs text-muted">Força da senha: {strength.label}</p>
    </div>
  );
}
