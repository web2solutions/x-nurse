'use client';

import { type InputHTMLAttributes } from 'react';
import { cn } from '../../cn';
import { Input } from '../primitives';
import { useUiSay } from '../../ui-locale';

const masks = {
  email: { inputMode: 'email' as const, autoComplete: 'email', placeholder: 'nome@dominio' },
  tel: { inputMode: 'tel' as const, autoComplete: 'tel', placeholder: 'DDD e número' },
  decimal: { inputMode: 'decimal' as const, autoComplete: 'off', placeholder: '0' },
};

/** A typed field whose keyboard and placeholder follow the contract format. */
export function MaskedInput({
  mask, className, ...props
}: InputHTMLAttributes<HTMLInputElement> & { mask: keyof typeof masks }) {
  const say = useUiSay();
  const chosen = masks[mask];
  return <Input className={cn(className)} {...chosen} placeholder={say(chosen.placeholder)} {...props} />;
}
