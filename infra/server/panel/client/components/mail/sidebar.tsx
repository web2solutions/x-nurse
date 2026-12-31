import {
  Archive, Inbox, PenLine, Send, ShieldAlert, Trash2, type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import type { Folder, MailList } from '../../../webmail.ts';
import {
  Avatar, AvatarFallback, Button, Separator,
} from '../../kit.ts';
import { whole } from '../../words.ts';
import { folderNames, initialOf } from './shared.ts';

const drawings: Readonly<Record<Folder, LucideIcon>> = {
  inbox: Inbox, sent: Send, archive: Archive, spam: ShieldAlert, trash: Trash2,
};
const row = 'flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] whitespace-nowrap hover:bg-muted/60 aria-[current]:bg-muted aria-[current]:font-medium';

/** The accounts and the folders, as the mail screens of the reference template draw them. */
export default function MailSidebar({
  list, account, folder, onAccount, onFolder, onWrite,
}: {
  list: MailList;
  account: string;
  folder: Folder;
  onAccount: (address: string) => void;
  onFolder: (folder: Folder) => void;
  onWrite: () => void;
}) {
  const shown = list.messages.filter((each) => account === '' || each.box === account);
  const count = (name: Folder) => shown.filter((each) => each.folder === name
    && (name === 'inbox' || name === 'spam' ? !each.seen : false)).length;
  const all = list.accounts.reduce((sum, { unread }) => sum + unread, 0);
  return (
    <nav aria-label="Contas e pastas" className="flex shrink-0 gap-3 overflow-auto border-b p-2 lg:w-14 lg:flex-col lg:border-r lg:border-b-0 xl:w-56">
      <Button type="button" size="sm" className="shrink-0 lg:w-full" title="Novo e-mail" onClick={onWrite}><PenLine aria-hidden="true" /><span className="lg:sr-only xl:not-sr-only">Novo e-mail</span></Button>
      <ul aria-label="Pastas" className="flex gap-1 lg:grid lg:gap-0.5">
        {(Object.keys(folderNames) as Folder[]).map((name) => {
          const Drawing = drawings[name];
          return (
            <li key={name}>
              <button type="button" onClick={() => onFolder(name)} title={folderNames[name]} aria-current={name === folder ? 'true' : undefined} className={row}>
                <Drawing aria-hidden="true" className={cn('size-3.5 shrink-0', name === folder && 'text-primary')} />
                <span className="flex-1 lg:sr-only xl:not-sr-only">{folderNames[name]}</span>
                {count(name) ? <span className="text-xs font-medium tabular-nums lg:hidden xl:inline">{whole(count(name))}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      <Separator className="hidden lg:block" />
      <p className="hidden px-2 text-xs text-muted-foreground xl:block">Contas</p>
      <ul aria-label="Contas" className="flex gap-1 lg:grid lg:gap-0.5">
        {[{ address: '', unread: all }, ...list.accounts].map(({ address, unread }) => (
          <li key={address}>
            <button type="button" onClick={() => onAccount(address)} title={address || 'Todas as contas'} aria-current={address === account ? 'true' : undefined} className={cn(row, 'min-h-10')}>
              <Avatar className="size-6"><AvatarFallback className={cn('text-[11px]', address === account && 'bg-primary text-primary-foreground')}>{address ? initialOf(address) : '∗'}</AvatarFallback></Avatar>
              <span className="min-w-0 flex-1 truncate lg:sr-only xl:not-sr-only">{address || 'Todas as contas'}</span>
              {unread ? <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground tabular-nums lg:hidden xl:inline">{whole(unread)}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
