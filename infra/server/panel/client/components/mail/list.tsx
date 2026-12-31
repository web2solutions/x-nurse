import {
  Paperclip, Pin, RotateCw, Search, Trash2,
} from 'lucide-react';
import { cn } from 'cn';
import type { Folder, MailRow } from '../../../webmail.ts';
import { AppliedFilters, type Applied } from '../widgets/applied.tsx';
import {
  Avatar, AvatarFallback, Button, InputGroup, InputGroupAddon, InputGroupInput,
} from '../../kit.ts';
import { Nothing } from '../../shell/shells.tsx';
import { moment, whole } from '../../words.ts';
import {
  change, folderNames, initialOf, nameOf,
} from './shared.ts';
import Tool from './tool.tsx';

export default function MailListPane({
  rows, folder, chosen, text, applied, onText, onOpen, onReload,
}: {
  rows: readonly MailRow[];
  folder: Folder;
  chosen: string;
  text: string;
  applied: readonly Applied[];
  onText: (text: string) => void;
  onOpen: (row: MailRow) => void;
  onReload: () => void;
}) {
  const groups = [
    { name: 'Fixadas', items: rows.filter((row) => row.pinned) },
    { name: folderNames[folder], items: rows.filter((row) => !row.pinned) },
  ].filter(({ items }) => items.length > 0);
  const emptied = (folder === 'trash' || folder === 'spam') && rows.length > 0;
  return (
    <>
      <div className="flex shrink-0 items-center gap-1 px-3 pt-2">
        <h2 className="mr-auto text-lg font-medium">{folderNames[folder]}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{whole(rows.length)}</span>
        {emptied ? (
          <Button type="button" variant="ghost" size="xs" onClick={() => change(rows.map((row) => row.id), folder === 'trash' ? 'delete' : 'trash').then(onReload)}>
            <Trash2 aria-hidden="true" />{folder === 'trash' ? 'Esvaziar' : 'Tudo para a lixeira'}
          </Button>
        ) : null}
        <Tool name="Atualizar" onClick={onReload}><RotateCw /></Tool>
      </div>
      <div className="shrink-0 border-b p-2">
        <InputGroup className="h-8">
          <InputGroupInput type="search" aria-label="Procurar mensagem" placeholder="Procurar mensagem" value={text} onChange={({ target }) => onText(target.value)} />
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        </InputGroup>
      </div>
      <AppliedFilters applied={applied} />
      {rows.length === 0 ? <Nothing title={text ? 'Nada com esta busca' : 'Nenhuma mensagem aqui'} /> : (
        <div className="min-h-0 flex-1 overflow-auto">
          {groups.map((group) => (
            <section key={group.name} aria-label={group.name}>
              <p className="px-3 pt-2 pb-1 text-xs text-muted-foreground">{group.name} ({whole(group.items.length)})</p>
              <ul>
                {group.items.map((row) => (
                  <li key={row.key}>
                    <button type="button" onClick={() => onOpen(row)} aria-current={row.key === chosen ? 'true' : undefined} className="flex w-full gap-3 border-l-2 border-transparent p-3 text-left hover:bg-muted/60 aria-[current]:border-primary aria-[current]:bg-muted/70">
                      <Avatar className="size-9"><AvatarFallback>{initialOf(folder === 'sent' ? row.to : row.from)}</AvatarFallback></Avatar>
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <span className="flex items-center gap-2">
                          <span className={cn('min-w-0 flex-1 truncate text-sm', !row.seen && 'font-semibold')}>{folder === 'sent' ? `Para ${nameOf(row.to)}` : nameOf(row.from) || '(sem remetente)'}</span>
                          {row.seen ? null : <span className="size-2 shrink-0 rounded-full bg-primary"><span className="sr-only">Não lida</span></span>}
                          {row.pinned ? <Pin aria-label="Fixada" className="size-3.5 shrink-0 text-muted-foreground" /> : null}
                          {row.files ? <Paperclip aria-label="Com anexo" className="size-3.5 shrink-0 text-muted-foreground" /> : null}
                          <time className="shrink-0 text-xs text-muted-foreground">{moment(row.at)}</time>
                        </span>
                        <span className={cn('truncate text-xs', row.seen ? 'text-muted-foreground' : 'font-medium')}>{row.subject || '(sem assunto)'}</span>
                        <span className="line-clamp-2 text-xs leading-5 text-muted-foreground">{row.start}</span>
                        <span className="truncate text-[11px] text-muted-foreground">{row.box}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
