import { useEffect, useState } from 'react';
import {
  CalendarClock, CheckCircle2, ClipboardList, FlaskConical, PackageOpen,
} from 'lucide-react';
import {
  Button, Card, CardContent, PageHeader,
} from '@x-nurse/ui';
import type { FeedFactView } from '@x-nurse/contracts';
import { api } from '../api';
import { FormatLocale, formatNumber } from '../format';
import { useSession } from '../session';
import { say, spokenTree } from '../say';

const kinds: Record<FeedFactView['kind'], { label: string; icon: typeof ClipboardList }> = spokenTree({
  protocol_started: { label: 'Protocolo iniciado', icon: ClipboardList },
  dose_confirmed: { label: 'Dose confirmada', icon: CheckCircle2 },
  item_reconstituted: { label: 'Item reconstituído', icon: FlaskConical },
  expiry: { label: 'Validade', icon: CalendarClock },
  low_stock: { label: 'Estoque baixo', icon: PackageOpen },
});

function detail(fact: FeedFactView): string {
  if (fact.kind === 'dose_confirmed') return `${formatNumber(Number(fact.detail), 2)} mg`;
  if (fact.kind === 'low_stock') return `${say('restam')} ${formatNumber(Number(fact.detail), 2)} mg`;
  if (fact.kind === 'expiry') return say('vence hoje');
  return '';
}

/** The group feed (001/FR-025, AC-025.1): the facts of the day, derived on read, newest first. */
export function FeedPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [facts, setFacts] = useState<FeedFactView[] | null>(null);
  const [error, setError] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    const day = new Intl.DateTimeFormat('en-CA').format(new Date());
    api.feed(token, day).then((view) => {
      if (current) setFacts(view.facts);
    }, () => { if (current) setError(true); });
    return () => { current = false; };
  }, [token, round]);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title={say('Feed do grupo')}
        description={say('O que aconteceu hoje no grupo: protocolos, doses, reconstituições, validades e estoque.')}
      />
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          {say('Não foi possível carregar o feed. Tente de novo.')}
        </p>
      ) : null}
      {facts !== null && facts.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-subtle" data-testid="feed-empty">
              {say('Nada por aqui ainda. Os fatos do dia aparecem quando o grupo registra atividade.')}
            </p>
          </CardContent>
        </Card>
      ) : null}
      <ol className="space-y-3" data-testid="feed-list">
        {(facts ?? []).map((fact) => {
          const kind = kinds[fact.kind];
          const Icon = kind.icon;
          return (
            <li key={`${fact.kind}:${fact.refId}`}>
              <Card>
                <CardContent className="flex items-center gap-3 pt-6">
                  <span className="text-primary"><Icon /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium" data-testid={`feed-fact-${fact.kind}`}>
                      {kind.label}
                      <span className="font-normal text-subtle"> · {fact.name}</span>
                    </p>
                    {detail(fact) !== '' ? (
                      <p className="text-xs text-subtle">{detail(fact)}</p>
                    ) : null}
                  </div>
                  <time className="text-xs text-subtle" dateTime={fact.at}>
                    {new Date(fact.at).toLocaleTimeString(FormatLocale.tag(), { hour: '2-digit', minute: '2-digit' })}
                  </time>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ol>
      <div>
        <Button variant="ghost" onClick={() => { setError(false); setFacts(null); setRound((value) => value + 1); }}>
          {say('Atualizar')}
        </Button>
      </div>
    </div>
  );
}
