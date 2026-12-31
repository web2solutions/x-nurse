import { useEffect, useState } from 'react';
import {
  Archive, ChevronDown, ChevronLeft, ChevronRight, Download, EllipsisVertical, Forward, Inbox, Mail, MailOpen,
  Paperclip, Pin, PinOff, Reply, ReplyAll, ShieldAlert, ShieldCheck, Trash2, X,
} from 'lucide-react';
import type { Attached, MailMessage, MailRow } from '../../../webmail.ts';
import {
  Avatar, AvatarFallback, Button, Collapsible, CollapsibleContent, CollapsibleTrigger, DropdownMenu,
  DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Separator,
} from '../../kit.ts';
import { live, useAsk } from '../../live.ts';
import { Nothing, Waiting } from '../../shell/shells.tsx';
import { moment } from '../../words.ts';
import { Editor, rich } from './editor.tsx';
import {
  change, initialOf, nameOf, sizeOf,
} from './shared.ts';
import Tool from './tool.tsx';

function save({ name, type, data }: Attached): void {
  const bytes = Uint8Array.from(window.atob(data), (each) => each.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  URL.revokeObjectURL(url);
}

export default function MailView({
  row, onClose, onStep, onForward, onChanged,
}: {
  row: MailRow;
  onClose: () => void;
  onStep: (by: 1 | -1) => void;
  onForward: (message: MailMessage) => void;
  onChanged: () => void;
}) {
  const { value, problem } = useAsk<MailMessage>({ kind: 'mail-read', id: row.id });
  const [answering, setAnswering] = useState<'one' | 'all' | null>(null);
  const [told, setTold] = useState('');
  useEffect(() => { setAnswering(null); setTold(''); }, [row.key]);
  // Opening a message reads it (048/FR-009).
  useEffect(() => { if (!row.seen) change([row.id], 'read').then(onChanged); }, [row.key]);
  const apply = (what: string, leaves = true) => change([row.id], what).then((reply) => {
    setTold(reply.message);
    if (leaves && reply.ok) onClose();
    onChanged();
  });
  const message = value && value.key === row.key ? value : null;
  const filed = row.folder === 'archive' || row.folder === 'trash';
  const fetched = (at: number) => live.ask({ kind: 'mail-file', id: message!.id, at }).then((found) => {
    if (found.ok) save(found.value as Attached);
    else setTold(found.message);
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="toolbar" aria-label="Ações da mensagem" className="flex shrink-0 flex-wrap items-center gap-1 border-b p-2">
        <Tool name="Fechar" onClick={onClose}><X /></Tool>
        <Separator orientation="vertical" className="h-4" />
        <Tool name="Anterior" onClick={() => onStep(-1)}><ChevronLeft /></Tool>
        <Tool name="Próxima" onClick={() => onStep(1)}><ChevronRight /></Tool>
        <span className="ml-auto" />
        <Tool name={row.pinned ? 'Desafixar' : 'Fixar'} pressed={row.pinned} onClick={() => apply(row.pinned ? 'unpin' : 'pin', false)}>{row.pinned ? <PinOff /> : <Pin />}</Tool>
        {filed
          ? <Tool name="Mover para a entrada" onClick={() => apply('inbox')}><Inbox /></Tool>
          : <Tool name="Arquivar" onClick={() => apply('archive')}><Archive /></Tool>}
        {row.folder === 'spam'
          ? <Tool name="Não é spam" onClick={() => apply('inbox')}><ShieldCheck /></Tool>
          : <Tool name="Marcar como spam" onClick={() => apply('spam')}><ShieldAlert /></Tool>}
        <Tool name="Responder" disabled={!message?.replyTo} onClick={() => setAnswering('one')}><Reply /></Tool>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Mais ações"><EllipsisVertical aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem disabled={!message?.replyTo} onSelect={() => setAnswering('all')}>
              <ReplyAll />Responder a todos</DropdownMenuItem>
            <DropdownMenuItem disabled={!message} onSelect={() => onForward(message!)}>
              <Forward />Encaminhar</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => apply('unread')}><MailOpen />Marcar como não lida</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Separator orientation="vertical" className="h-4" />
        <Tool name={row.folder === 'trash' ? 'Apagar para sempre' : 'Mover para a lixeira'} onClick={() => apply(row.folder === 'trash' ? 'delete' : 'trash')}>
          <Trash2 className="text-bad" /></Tool>
      </div>
      {problem ? <Nothing icon={<Mail />} title={problem} /> : null}
      {!message && !problem ? <div className="p-4"><Waiting /></div> : null}
      {message ? (
        <article className="min-h-0 flex-1 overflow-auto p-4">
          <div className="grid content-start gap-3">
            {told ? <p role="status" className="text-[13px] text-warn">{told}</p> : null}
            <header className="grid gap-1">
              <h2 className="text-base font-medium break-words">{message.subject || '(sem assunto)'}</h2>
              <p className="text-xs text-muted-foreground">{moment(message.at)}</p>
            </header>
            <Separator />
            <div className="flex gap-2.5">
              <Avatar className="size-9"><AvatarFallback>{initialOf(message.from)}</AvatarFallback></Avatar>
              <div className="min-w-0 text-xs break-words">
                <p className="text-sm font-medium">{nameOf(message.from) || '(sem remetente)'}</p>
                <p className="text-muted-foreground">{message.sender}</p>
                <p className="text-muted-foreground">Para: <span className="text-foreground">{message.to || message.box}</span>
                  </p>
                {message.cc ? <p className="text-muted-foreground">Cc: <span className="text-foreground">{message.cc}</span>
                  </p> : null}
              </div>
            </div>
            <Separator />
            {message.files.length > 0 ? (
              <Collapsible defaultOpen>
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="px-1 text-muted-foreground">Anexos ({message.files.length})<ChevronDown aria-hidden="true" />
                    </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="flex flex-wrap gap-2 pt-1">
                    {message.files.map((file, at) => (
                      <li key={`${file.name}-${at}`}>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          title={`Salvar ${file.name}`}
                          onClick={() => fetched(at)}
                        >
                          <Paperclip aria-hidden="true" />
                            <span className="max-w-56 truncate">{file.name}</span><span className="text-muted-foreground">{sizeOf(file.bytes)}</span><Download aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            ) : null}
            {message.html
              // The server wrote this HTML again, from a list of marks without attributes (048/FR-013).
              ? <div className={rich} dangerouslySetInnerHTML={{ __html: message.html }} />
              : <div className="text-sm break-words whitespace-pre-wrap">{message.text || '(sem texto)'}</div>}
            {message.cut ? <p className="text-[13px] text-warn">A mensagem é grande demais, e só o começo está aqui.</p> : null}
            {message.replyTo !== null && answering === null ? (
              <Button type="button" variant="outline" className="h-auto min-h-9 justify-start text-left whitespace-normal text-muted-foreground" onClick={() => setAnswering('one')}>
                <Reply aria-hidden="true" />Responder a {nameOf(message.from)}…</Button>
            ) : null}
            {message.replyTo !== null && answering !== null ? (
              <Editor
                key={`${row.key}-${answering}`}
                send={answering === 'all' ? 'Responder a todos' : 'Responder'}
                label="Resposta"
                onSend={(written) => live.act('mail-reply', { id: message.id, all: answering === 'all', ...written }).then((reply) => {
                  onChanged();
                  return reply;
                })}
              >
                <p className="px-2 text-xs text-muted-foreground">De <strong className="text-foreground">{message.box}</strong> para <strong className="text-foreground">{message.replyTo}</strong>
                  </p>
              </Editor>
            ) : null}
          </div>
        </article>
      ) : null}
    </div>
  );
}
