import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  Button, Card, CardContent, PageHeader,
} from '@x-nurse/ui';
import type { PublicEntryView } from '@x-nurse/contracts';
import { api } from '../api';
import { say } from '../say';
import { FormatLocale } from '../format';

type NewsItem = {
  slug: string;
  title: string;
  summary: string;
  source: string;
  destination: string;
  date: string;
};

function text(fields: PublicEntryView['fields'], preferred: string, fallback: string): string {
  const value = fields[preferred] ?? fields[fallback];
  return typeof value === 'string' ? value : '';
}

const dateLabel = (iso: string): string => {
  const date = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(FormatLocale.tag(), { timeZone: 'UTC' });
};

/**
 * The account news feed (001/FR-036, AC-036.1): the same published feed the public site shows,
 * opened inside the account. Five fields only — title, date, source, summary, and destination —
 * newest first; the item links out and has no body of its own. Scheduled items stay hidden
 * until their time because the public API applies `visible_from`.
 */
export function NewsPage() {
  const [items, setItems] = useState<NewsItem[] | null>(null);
  const [error, setError] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    api.publicEditorial('news').then((entries) => {
      if (!current) return;
      setItems(entries
        .map((entry) => ({
          slug: entry.slug,
          title: text(entry.fields, 'titlePt', 'titleEn'),
          summary: text(entry.fields, 'summaryPt', 'summaryEn'),
          source: text(entry.fields, 'source', 'source'),
          destination: text(entry.fields, 'destination', 'destination'),
          date: text(entry.fields, 'newsDate', 'newsDate') || entry.visibleFrom.slice(0, 10),
        }))
        .filter((item) => item.title !== '')
        .sort((left, right) => right.date.localeCompare(left.date)));
    }, () => { if (current) setError(true); });
    return () => { current = false; };
  }, [round]);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title={say('Notícias')}
        description={say('O que a equipe acompanha, com a fonte de cada item.')}
      />
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          {say('Não foi possível carregar as notícias. Tente de novo.')}
        </p>
      ) : null}
      {items !== null && items.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-subtle" data-testid="news-empty">
              {say('Nenhuma notícia publicada por enquanto.')}
            </p>
          </CardContent>
        </Card>
      ) : null}
      <ol className="space-y-3" data-testid="news-list">
        {(items ?? []).map((item) => (
          <li key={item.slug} data-testid="news-item">
            <Card>
              <CardContent className="pt-6">
                <p className="text-xs text-subtle">
                  <time dateTime={item.date}>{dateLabel(item.date)}</time>
                  {item.source ? <> · {item.source}</> : null}
                </p>
                <h2 className="mt-2 text-lg font-semibold">{item.title}</h2>
                {item.summary ? <p className="mt-2 text-sm leading-relaxed text-subtle">{item.summary}</p> : null}
                {item.destination ? (
                  <p className="mt-3">
                    <a
                      href={item.destination}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                    >
                      {say('Ler na fonte')}<ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>
      <div>
        <Button
          variant="ghost"
          onClick={() => { setError(false); setItems(null); setRound((value) => value + 1); }}
        >
          {say('Atualizar')}
        </Button>
      </div>
    </div>
  );
}
