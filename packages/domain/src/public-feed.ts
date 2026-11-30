export type PublicDose = {
  time: string;
  substance: string;
  dose: string;
  member: string;
  healthNotes?: string;
  stock?: number;
};

export type PublicNews = {
  title: string;
  date: string;
  source: string;
  summary: string;
  destination?: string;
};

export function protocolPage(link: { revoked: boolean; name: string; substances: string[] }): {
  name: string;
  substances: string[];
} | null {
  if (link.revoked) {
    return null;
  }
  return { name: link.name, substances: link.substances };
}

export function calendarFeed(
  token: { revoked: boolean },
  events: readonly PublicDose[],
): string | null {
  if (token.revoked) {
    return null;
  }
  const body = events.map((event) => (
    `BEGIN:VEVENT\nSUMMARY:${event.time} ${event.substance} ${event.dose} ${event.member}\nEND:VEVENT`
  )).join('\n');
  return `BEGIN:VCALENDAR\n${body}\nEND:VCALENDAR`;
}

export function publicNews(items: readonly PublicNews[]): Pick<PublicNews, 'title' | 'date' | 'source' | 'summary'>[] {
  return items.map((item) => ({
    title: item.title,
    date: item.date,
    source: item.source,
    summary: item.summary,
  }));
}

export function recordAffiliateClick(
  clicks: readonly string[],
  code: string,
): string[] {
  return [...clicks, code];
}
