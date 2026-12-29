/**
 * 040/FR-030: visitors of the laboratory, for the work on the screens. They ask nginx by its
 * public side, at a pace
 * that changes with the time, and some of them behave as robots or meet an error. Never used by a
 * test.
 */
const server = process.env.SERVER ?? '';
const people = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0 Safari/537.36';
const visits = [
  {
    host: 'x-coach.app', path: '/', weight: 24, agent: people,
  },
  {
    host: 'x-coach.app', path: '/pt/alimentos', weight: 18, agent: people,
  },
  {
    host: 'x-coach.app', path: '/app/', weight: 10, agent: people,
  },
  {
    host: 'api.x-coach.app', path: '/v1/health', weight: 20, agent: people,
  },
  {
    host: 'api.x-coach.app', path: '/v1/foods?limit=20', weight: 16, agent: people,
  },
  {
    host: 'office.x-coach.app', path: '/', weight: 3, agent: people,
  },
  {
    host: 'x-coach.app', path: '/robots.txt', weight: 5, agent: 'Googlebot/2.1 (+http://www.google.com/bot.html)',
  },
  {
    host: 'api.x-coach.app', path: '/v1/broken', weight: 1, agent: people,
  },
];
const total = visits.reduce((sum, { weight }) => sum + weight, 0);
const choose = () => {
  let place = Math.random() * total;
  return visits.find(({ weight }) => {
    place -= weight;
    return place < 0;
  }) ?? visits[0]!;
};
const wait = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

for (;;) {
  const { host, path, agent } = choose();
  // eslint-disable-next-line no-await-in-loop
  await fetch(`https://${server}${path}`, {
    headers: { host, 'user-agent': agent }, tls: { rejectUnauthorized: false, serverName: host },
  }).then((answer) => answer.arrayBuffer()).catch(() => null);
  const pace = 260 + 180 * Math.sin(Date.now() / 90_000);
  // eslint-disable-next-line no-await-in-loop
  await wait(pace * (0.4 + Math.random()));
}
