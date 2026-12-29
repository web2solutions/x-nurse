/**
 * Gives the laboratory a past, so that every screen has what to draw: thirty days of measures, a
 * week of visitors of
 * many countries, attacks, releases, and falls. It runs only inside the laboratory, and never
 * with the product.
 * The addresses are the ones that the standards keep for documents. Usage: bun past.ts panel.db
 */
import { Database } from 'bun:sqlite';

const [name] = process.argv.slice(2);
if (!name) throw new Error('usage: past.ts panel.db');
const file = new Database(name);
file.exec('PRAGMA busy_timeout = 10000');
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const now = Date.now();
if (file.query<{ count: number }, []>("SELECT count(*) AS count FROM origin WHERE network LIKE '203.0.113.%'").get()!.count > 0) process.exit(0);

// The same numbers in every laboratory.
let seed = 7;
const random = () => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed / 2_147_483_647;
};
const pick = <T>(list: readonly (readonly [T, number])[]): T => {
  let left = random() * list.reduce((sum, [, weight]) => sum + weight, 0);
  return (list.find(([, weight]) => { left -= weight; return left <= 0; }) ?? list[0]!)[0];
};
/** People sleep, and train after work. */
const busy = (at: number) => {
  const clock = new Date(at - 3 * hour);
  const time = clock.getUTCHours();
  const week = clock.getUTCDay() % 6 === 0 ? 0.55 : 1;
  return week * (0.12 + 0.5 * Math.exp(-((time - 8) ** 2) / 10)
    + 0.9 * Math.exp(-((time - 19) ** 2) / 14)
      + 0.3 * Math.exp(-((time - 13) ** 2) / 12));
};
const countries = [['BR', 60], ['PT', 14], ['US', 9], ['AO', 4], ['MZ', 3], ['ES', 3], ['AR', 3], ['GB', 2], ['DE', 2], ['JP', 1], ['FR', 1], ['CA', 1]] as const;
const bad = [['RU', 4], ['CN', 5], ['NL', 3], ['US', 3], ['VN', 2], ['IN', 2]] as const;
const pages = [['/pt', 10], ['/pt/alimentos', 9], ['/pt/exercicios', 8], ['/pt/receitas', 6], ['/pt/alimentos/arroz-integral', 4], ['/en/foods', 2], ['/app', 6]] as const;
const calls = [['/v1/app/auth/session', 8], ['/v1/foods', 5], ['/v1/diary', 6], ['/v1/workouts', 5], ['/v1/measures', 3]] as const;
const probes = ['/.env', '/wp-login.php', '/.git/config', '/phpmyadmin', '/backup.sql', '/actuator/env'] as const;
const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 20_1 like Mac OS X) AppleWebKit/605.1.15 Version/20.1 Mobile/15E148 Safari/604.1';
const desk = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36';

type Who = { address: string; country: string; kind: 'person' | 'robot' | 'attack'; agent: string; reasons: string[]; score: number };
const who: Who[] = Array.from({ length: 420 }, (_, index) => {
  const address = `${['203.0.113', '198.51.100'][index % 2]}.${1 + Math.floor(index / 2)}`;
  if (index % 14 === 0) {
    return {
      address, country: pick(bad), kind: 'attack', agent: index % 28 === 0 ? 'sqlmap/1.8' : 'python-requests/2.32', score: 20 + (index % 3) * 10, reasons: [`procurou ${probes[index % probes.length]}`, ...(index % 28 === 0 ? ['usa um programa de ataque'] : [])],
    };
  }
  if (index % 9 === 0) {
    return {
      address, country: 'US', kind: 'robot', agent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', score: 0, reasons: [],
    };
  }
  const near = index % 45 === 1;
  return {
    address, country: near ? pick(bad) : pick(countries), kind: 'person', agent: index % 3 === 0 ? desk : phone, score: near ? 10 : 0, reasons: near ? [`procurou ${probes[index % probes.length]}`] : [],
  };
});
const ask = file.query(`INSERT INTO request (at, network, address, host, method, path, status, bytes, ms, serviceMs, agent, source, odd, code, cause, kind, country, pathSource, countryVersion, kindVersion)
  VALUES (?, ?1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', ?, ?, ?, 'original', 1, 1)`.replace('?1', '?'));
const seen = new Map<string, { first: number; last: number; count: number; errors: number }>();
const first = file.query<{ at: number }, []>('SELECT coalesce(min(at), 0) AS at FROM request').get()!.at || now;

file.transaction(() => {
  for (let at = now - 7 * day; at < first; at += minute) {
    const count = Math.floor(busy(at) * 4 + random());
    for (let each = 0; each < count; each += 1) {
      const visitor = who[Math.floor(random() * who.length)]!;
      const attack = visitor.kind === 'attack';
      const api = !attack && random() < 0.35;
      const path = attack
        ? probes[Math.floor(random() * probes.length)]!
        : pick(api ? calls : pages);
      const [status, cause] = attack ? [404, 'probe'] as const : pick([
        [[200, 'fine'], 930], [[404, 'not-found'], 22], [[404, 'broken-link'], 8], [[499, 'gave-up'], 9], [[429, 'limited'], 5], [[401, 'refused'], 14], [[500, 'failed'], 5], [[504, 'late'], 2],
      ] as const);
      const ms = cause === 'late' ? 30_000 : Math.round((api ? 24 : 9) * Math.exp(random() * 3));
      const time = at + Math.floor(random() * minute);
      ask.run(time, visitor.address, visitor.address, api ? 'api.x-coach.app' : 'x-coach.app', api && random() < 0.3 ? 'POST' : 'GET', cause === 'broken-link' ? '/pt/receitas/antiga' : path, status, 800 + Math.floor(random() * 60_000), ms, attack ? null : Math.round(ms * 0.8), visitor.agent, cause === 'broken-link' ? 'x-coach.app' : '', cause, visitor.kind, visitor.country);
      const known = seen.get(visitor.address) ?? {
        first: time, last: time, count: 0, errors: 0,
      };
      seen.set(visitor.address, {
        first: known.first,
        last: time,
        count: known.count + 1,
        errors: known.errors
          + Number(status >= 400),
      });
    }
  }
  const origin = file.query(`INSERT OR IGNORE INTO origin (network, address, country, kind, verified, agent, firstAt, lastAt, requests, errors, score, reasons, times, until, ownerAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL)`);
  who.forEach((visitor) => {
    const known = seen.get(visitor.address);
    if (known) origin.run(visitor.address, visitor.address, visitor.country, visitor.kind, visitor.kind === 'robot' ? 1 : null, visitor.agent, known.first, known.last, known.count, known.errors, visitor.score, JSON.stringify(visitor.reasons));
  });

  // Each measure keeps the size that it has now, and moves with the hours of the day.
  const measures = file.query<{ key: string; usual: number; least: number }, []>('SELECT key, avg(average) AS usual, min(at) AS least FROM minute GROUP BY 1').all();
  const put = { minute: file.query('INSERT OR IGNORE INTO minute VALUES (?, ?, ?, ?)'), hour: file.query('INSERT OR IGNORE INTO hour VALUES (?, ?, ?, ?)') };
  const flat = /memory|disk|size|own|files|connections|cache/u;
  measures.forEach(({ key, usual, least }) => {
    const value = (at: number) => {
      const wave = flat.test(key)
        ? 0.92 + 0.12 * busy(at) + random() * 0.03
        : 0.25 + 1.5 * busy(at) + random() * 0.35;
      return usual * wave * (key === 'disk' ? 1 - (now - at) / (200 * day) : 1);
    };
    for (let at = Math.floor((now - 2 * day) / minute) * minute; at < least; at += minute) {
      const point = value(at);
      put.minute.run(key, at, point, point * 1.3);
    }
    for (let at = Math.floor((now - 30 * day) / hour) * hour; at < least - hour; at += hour) {
      const point = value(at);
      put.hour.run(key, at, point, point * 1.6);
    }
  });

  const period = file.query('INSERT OR IGNORE INTO period VALUES (?, ?, ?, ?)');
  const services = file.query<{ service: string; since: number }, []>('SELECT service, min(since) AS since FROM period GROUP BY 1').all();
  services.forEach(({ service, since }, index) => {
    const fall = now - (3 + index * 2) * day;
    const long = (4 + index) * minute;
    period.run(service, now - 30 * day, fall, 1);
    period.run(service, fall, fall + long, 0);
    period.run(service, fall + long, since, 1);
  });
  const mark = file.query('INSERT OR IGNORE INTO mark VALUES (?, ?, ?)');
  [26, 9, 3, 1.2].forEach((ago, index) => mark.run(Math.round(now - ago * day), 'release', ['4b9fb5f8', '84da9a09', 'a6ae3934', '571ecf80'][index]!));
})();
process.stdout.write(`${seen.size} origins and a past of thirty days\n`);
