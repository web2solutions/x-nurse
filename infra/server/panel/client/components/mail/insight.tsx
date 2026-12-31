import { useState, type ReactNode } from 'react';
import {
  Ban, Inbox, Send, ShieldAlert, ShieldCheck, ShieldOff, Unlock,
} from 'lucide-react';
import { cn } from 'cn';
import type { MailServer } from '../../../mail-admin.ts';
import type { MailStats, Suspect } from '../../../mail-stats.ts';
import {
  Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../../kit.ts';
import { live, useAsk } from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import { Nothing, Panel, Waiting } from '../../shell/shells.tsx';
import { moment, whole } from '../../words.ts';
import Bars, { Ranks } from './bars.tsx';
import { sizeOf } from './shared.ts';

const shell = 'grid min-h-0 flex-1 content-start gap-3 overflow-auto p-3 sm:p-4';

function useStats() {
  const [again, setAgain] = useState(0);
  return { ...useAsk<MailStats>({ kind: 'mail-stats' }, again), reload: () => setAgain((n) => n + 1) };
}

function Figure({
  icon, label, value, tone,
}: { icon: ReactNode; label: string; value: string; tone?: 'warn' | 'bad' | undefined }) {
  return (
    <div className="grid gap-1 rounded-xl bg-card p-3 ring-1 ring-foreground/10">
      <span className="flex items-center gap-2 text-xs text-muted-foreground"><span aria-hidden="true" className="grid size-6 place-items-center rounded-md bg-muted [&_svg]:size-3.5">{icon}</span>{label}</span>
      <strong className={cn('text-[26px] leading-8 font-semibold tabular-nums', tone === 'warn' && 'text-warn', tone === 'bad' && 'text-bad')}>{value}</strong>
    </div>
  );
}

export function MailIndicators(): ReactNode {
  const { value, problem } = useStats();
  if (problem) return <Nothing title={problem} />;
  if (!value) return <div className="p-4"><Waiting /></div>;
  const sum = (key: 'received' | 'spam' | 'sent' | 'refused') => value.days.reduce((total, day) => total + day[key], 0);
  const arrived = sum('received') + sum('spam');
  const share = arrived === 0 ? '0%' : `${Math.round((sum('spam') / arrived) * 100)}%`;
  return (
    <div className={shell}>
      <div role="group" aria-label="Números dos últimos 14 dias" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Figure icon={<Inbox />} label="Recebidas (14 dias)" value={whole(sum('received'))} />
        <Figure icon={<Send />} label="Enviadas" value={whole(sum('sent'))} />
        <Figure icon={<ShieldAlert />} label="Spam" value={share} tone={sum('spam') ? 'warn' : undefined} />
        <Figure icon={<Ban />} label="Recusadas" value={whole(sum('refused'))} tone={sum('refused') ? 'bad' : undefined} />
        <Figure icon={<ShieldCheck />} label="Origens fechadas" value={whole(value.suspects.filter((each) => each.closed).length)} />
      </div>
      <Panel title="Mensagens por dia"><Bars days={value.days} /></Panel>
      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Quem mais envia">{value.senders.length ? <Ranks rows={value.senders.map(({ name, count }) => ({ name, value: count }))} format={whole} /> : <p className="text-[13px] text-muted-foreground">Nada ainda.</p>}</Panel>
        <Panel title="Mensagens por conta"><Ranks rows={value.accounts.map((each) => ({ name: each.address, value: each.messages })).sort((a, b) => b.value - a.value)} format={whole} /></Panel>
        <Panel title="Espaço por conta"><Ranks rows={value.accounts.map((each) => ({ name: each.address, value: each.bytes })).sort((a, b) => b.value - a.value)} format={(bytes) => (bytes ? sizeOf(bytes) : '—')} /></Panel>
      </div>
    </div>
  );
}

/** 048/FR-017: who sends spam or is refused, and the way to close it in the firewall. */
export function MailProtection(): ReactNode {
  const { value, problem, reload } = useStats();
  const [again, setAgain] = useState(0);
  const server = useAsk<MailServer>({ kind: 'mail-server' }, again);
  const [told, setTold] = useState('');
  if (problem) return <Nothing title={problem} />;
  if (!value || !server.value) return <div className="p-4"><Waiting /></div>;
  const close = (each: Suspect) => live.act(each.closed ? 'origin-open' : 'origin-close', each.closed
    ? { network: each.network }
    : { network: each.network, hours: 168, reason: 'spam' }).then((reply) => {
    setTold(reply.message);
    reload();
  });
  const open = value.suspects.filter((each) => !each.closed);
  return (
    <div className={shell}>
      <p role="status" className="text-[13px] text-warn">{told}</p>
      <Panel
        title="Origens suspeitas"
        note={whole(value.suspects.length)}
        flush
        help="Quem enviou spam ou foi recusado nos últimos 14 dias. Fechar bloqueia e-mail e páginas por 7 dias no firewall."
        tools={(
          <>
            <Button type="button" variant="destructive" size="sm" disabled={open.length === 0} onClick={() => live.act('origin-close', { networks: open.map((each) => each.network), hours: 168, reason: 'spam' }).then((reply) => { setTold(reply.message); reload(); })}><Ban aria-hidden="true" />Fechar todas ({whole(open.length)})</Button>
            <Button asChild variant="outline" size="sm"><a href={hrefOf('firewall', {})}>Ver o firewall</a></Button>
          </>
        )}
      >
        {value.suspects.length === 0 ? <Nothing icon={<ShieldCheck />} title="Ninguém suspeito" /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Origem</TableHead><TableHead>Motivo</TableHead><TableHead>Recusas</TableHead><TableHead>Spam</TableHead><TableHead>Última vez</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
            <TableBody>
              {value.suspects.map((each) => (
                <TableRow key={each.network}>
                  <TableCell className="font-mono text-xs">{each.network}{each.closed ? <span className="ml-2 rounded-full bg-bad/15 px-1.5 text-bad">fechada</span> : null}</TableCell>
                  <TableCell className="whitespace-normal">{each.reason}</TableCell>
                  <TableCell>{whole(each.refused)}</TableCell>
                  <TableCell>{whole(each.spam)}</TableCell>
                  <TableCell>{moment(each.last)}</TableCell>
                  <TableCell className="text-right"><Button type="button" size="sm" variant={each.closed ? 'outline' : 'destructive'} onClick={() => close(each)}>{each.closed ? <Unlock aria-hidden="true" /> : <Ban aria-hidden="true" />}{each.closed ? 'Abrir' : 'Fechar no firewall'}</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Panel title="Remetentes bloqueados" note={whole(server.value.blocked.length)}>
        {server.value.blocked.length === 0 ? <p className="text-[13px] text-muted-foreground">Nenhum. Marcar uma mensagem como spam bloqueia o remetente.</p> : (
          <ul className="grid gap-1">
            {server.value.blocked.map((address) => (
              <li key={address} className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1 truncate">{address}</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => live.act('mail-admin', { what: 'unblock', address }).then(() => setAgain((n) => n + 1))}><ShieldOff aria-hidden="true" />Desbloquear</Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
