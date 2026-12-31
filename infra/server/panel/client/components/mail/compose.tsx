import { useState } from 'react';
import { X } from 'lucide-react';
import type { MailAccount } from '../../../webmail.ts';
import { Input, NativeSelect, NativeSelectOption } from '../../kit.ts';
import { live } from '../../live.ts';
import { Editor } from './editor.tsx';
import Tool from './tool.tsx';

export type Start = { from: string; to: string; subject: string; body: string };

export function Compose({
  accounts, start, onClose, onSent,
}: {
  accounts: readonly MailAccount[]; start: Start; onClose: () => void; onSent: () => void;
}) {
  const usual = accounts.find((each) => each.address.startsWith('contato@')) ?? accounts[0];
  const [from, setFrom] = useState(start.from || (usual?.address ?? ''));
  const [to, setTo] = useState(start.to);
  const [cc, setCc] = useState('');
  const [subject, setSubject] = useState(start.subject);
  const line = 'grid grid-cols-[4rem_1fr] items-center gap-2 text-xs text-muted-foreground';
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b p-2">
        <Tool name="Fechar" onClick={onClose}><X /></Tool>
        <h2 className="text-base font-medium">Novo e-mail</h2>
      </div>
      <div className="grid min-h-0 flex-1 content-start gap-3 overflow-auto p-4">
        <Editor
          initial={start.body}
          onSend={(written) => live.act('mail-send', {
            from, to, cc, subject, ...written,
          }).then((reply) => { if (reply.ok) onSent(); return reply; })}
        >
          <div className="grid gap-2 border-b p-2">
            <div className={line}><span>De</span>
              <NativeSelect aria-label="De" value={from} onChange={({ target }) => setFrom(target.value)}>
                {accounts.map(({ address }) => (
                  <NativeSelectOption key={address} value={address}>{address}</NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className={line}>
              <span>Para</span><Input aria-label="Para" value={to} onChange={({ target }) => setTo(target.value)} placeholder="nome@exemplo.org, outro@exemplo.org" /></div>
            <div className={line}>
              <span>Cc</span><Input aria-label="Cc" value={cc} onChange={({ target }) => setCc(target.value)} /></div>
            <div className={line}>
              <span>Assunto</span><Input aria-label="Assunto" value={subject} onChange={({ target }) => setSubject(target.value)} /></div>
          </div>
        </Editor>
      </div>
    </div>
  );
}
