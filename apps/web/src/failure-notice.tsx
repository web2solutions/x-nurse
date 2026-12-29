import { useState, useSyncExternalStore } from 'react';
import { Copy, X } from 'lucide-react';
import { Button } from '@x-nurse/ui';
import type FailureCodes from './failure-codes';
import { say } from './say';

/** Shows the code of a failure of the server on every screen (038/AC-015.1). */
export function FailureNotice({ codes }: { codes: FailureCodes }) {
  const code = useSyncExternalStore(codes.subscribe, codes.last);
  const [copied, setCopied] = useState<string | null>(null);
  if (code === null) {
    return null;
  }
  return (
    <div
      role="status"
      data-testid="failure-notice"
      className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-md items-start gap-2 rounded-xl border border-border bg-elevated p-3 text-sm text-foreground shadow-xl lg:bottom-4"
    >
      <div className="min-w-0 flex-1">
        <p className="font-medium">{say('Algo falhou no nosso servidor.')}</p>
        <p className="text-muted">{say('Se falar com o suporte, informe este código:')}</p>
        <code className="mt-1 block break-all font-mono text-xs">{code}</code>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-11"
        aria-label={say(copied === code ? 'Código copiado' : 'Copiar o código')}
        onClick={() => {
          // A browser may refuse the clipboard. The code stays on the screen to be read.
          navigator.clipboard?.writeText(code).then(() => setCopied(code), () => undefined);
        }}
      >
        <Copy aria-hidden />
      </Button>
      <Button variant="ghost" size="icon" className="size-11" aria-label={say('Fechar aviso')} onClick={codes.dismiss}>
        <X aria-hidden />
      </Button>
    </div>
  );
}
