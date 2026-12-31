import { duration, reasonOf } from './advice.ts';
import type { MailSummary } from './mail-stats.ts';
import type { PartialSnapshot, Snapshot } from './metrics.ts';
import { siteNames } from './nginx-settings.ts';
import type Requests from './requests.ts';
import type { ServiceKey, UnitView } from './services.ts';
import type { EvidenceTarget } from './evidence.ts';

/**
 * One thing that harms a visitor or the server, with one cause (040/FR-012). `key` stays the same
 * while the cause is the same. The owner reads `text` and `fix`; the issue in Linear is in
 * English, as the project.
 */
export type Problem = {
  key: string;
  text: string;
  fix: string;
  /** The screen of the panel that shows it. */
  screen: string;
  /** A structured read-only destination; absent only for legacy stored problems. */
  target?: EvidenceTarget;
  /** Explicit rule coverage; absent only in stored legacy occurrences. */
  family?: ProblemFamily;
  /** Only newly created overflow issues have a complete ledger of their exact causes. */
  aggregate?: { members: readonly string[]; complete: true };
  issue: { title: string; evidence: string[]; where: string; check: string };
};
export type ProblemFamily = `service:${ServiceKey}` | 'disk' | 'backup' | 'certificates' | 'jobs'
  | 'pages' | 'release' | 'queries' | 'requests' | 'incidents' | 'firewall' | 'mail';
export type ProblemSample = {
  at: number; problems: readonly Problem[]; observed: readonly ProblemFamily[];
};

const day = 24 * 60 * 60_000;
const whole = (value: number) => Math.round(value).toLocaleString('pt-BR');

const serviceNames: Readonly<Record<string, readonly [string, string]>> = {
  api: ['A API', 'infra/server/files/xnurse-api.service and apps/api'],
  site: ['O site', 'infra/server/files/xnurse-site.service and apps/site'],
  database: ['O PostgreSQL', 'infra/server/files/postgresql.conf'],
  nginx: ['O nginx', 'infra/server/files/nginx'],
  cache: ['O Redis', 'infra/server/files/redis-server.conf'],
  mail: ['O e-mail do servidor', 'infra/server/files/postfix.cf'],
  guard: ['O fail2ban', 'infra/server/files/fail2ban.local'],
  firewall: ['O firewall', 'infra/server/files/nftables.conf'],
  data: ['O pg-view', 'infra/server/files/xnurse-pg-view.service'],
};

function serviceProblems(units: readonly UnitView[], release: Snapshot['release'] | undefined): Problem[] {
  return units
    .filter(
      ({ key, state }) => key in serviceNames
        && state !== 'active'
        // Without a version there is no product to run yet.
        && !((!release || release.current === null) && (key === 'api' || key === 'site')),
    )
    .map(({ key, state, unit }) => {
      const [name, where] = serviceNames[key]!;
      // systemd calls a service that a command stopped `inactive`, and one that failed `failed`.
      if (key === 'site' && state === 'inactive') {
        return {
          key: `down:${key}`,
          text: 'A geração das páginas está parada. O site continua no ar.',
          fix: 'Um comando a parou, e um deploy não a inicia. Use Iniciar em Servidor.',
          screen: 'servidor',
          issue: {
            title: `The service ${unit} is stopped`,
            evidence: [
              `State: ${state}. A command stopped it, and a release keeps it stopped (035/AC-016.5)`,
            ],
            where: 'The panel, screen Servidor. Only the owner decides when it starts',
            check: `\`systemctl is-active ${unit}\` answers \`active\` for ten minutes`,
          },
        };
      }
      return {
        key: `down:${key}`,
        family: `service:${key}`,
        text: `${name} está fora do ar.`,
        fix: key === 'firewall'
          ? 'Entre no servidor e rode o setup de novo: as regras voltam com ele.'
          : 'Abra o serviço em Servidor, veja o log e use Iniciar.',
        screen: 'servidor',
        target: { screen: 'servidor', kind: 'service', service: key },
        issue: {
          title: `The service ${unit} is not running`,
          evidence: [`State: ${state}`],
          where,
          check: `\`systemctl is-active ${unit}\` answers \`active\` for ten minutes`,
        },
      };
    });
}

function queryProblems(database: Snapshot['database']): Problem[] {
  return (database?.queries?.slow ?? [])
    .filter(({ meanMs }) => meanMs >= 100)
    .map((query) => {
      const { text, fix } = reasonOf(query);
      return {
        key: `query:${query.id}`,
        text: `${query.verb} ${query.tables.join(', ') || 'o banco'} leva ${duration(query.meanMs)}. ${text}`,
        fix,
        screen: 'postgresql',
        target: { screen: 'postgresql', kind: 'query', id: query.id },
        issue: {
          title: `Slow statement on ${query.tables.join(', ') || 'the database'}: ${Math.round(query.meanMs)} ms on average`,
          evidence: [
            `Average ${Math.round(query.meanMs)} ms, longest ${Math.round(query.maxMs)} ms, ${query.calls} calls`,
            `Each call reads ${Math.round(query.blocksEach)} blocks and gives ${Math.round(query.rowsEach)} rows`,
            `Statement:\n\`\`\`sql\n${query.text}\n\`\`\``,
          ],
          where: 'packages/adapters/src: search for the tables above',
          check: 'The average of this statement stays below 100 ms after its count starts again',
        },
      };
    });
}

function mailProblems({ stuck, receiver }: MailSummary, stopped = false): Problem[] {
  // A stopped service is already a problem of its own.
  const deaf: Problem[] = !stopped && receiver && !receiver.answers ? [{
    key: 'mail:deaf',
    text: 'O programa que recebe e-mail está no ar, mas não responde.',
    fix: 'Abra E-mail, Servidor, veja o log e use Reiniciar.',
    screen: 'email',
    issue: {
      title: 'The mail receiver does not answer on port 25',
      evidence: [receiver.listening ? 'A program holds port 25 and does not greet' : 'No program holds port 25'],
      where: 'infra/server/files/postfix.cf; `ss -ltnp` and the log of postfix@-',
      check: 'A connection to 127.0.0.1:25 is greeted with 220 for ten minutes',
    },
  }] : [];
  if (stuck === 0) return deaf;
  return [...deaf, {
    key: 'mail:stuck',
    text: stuck === 1 ? '1 e-mail está parado na fila há mais de 30 min.' : `${whole(stuck)} e-mails estão parados na fila há mais de 30 min.`,
    fix: 'Abra E-mail, Servidor: a fila diz o motivo.',
    screen: 'email',
    issue: {
      title: 'Mail waits in the queue of the server',
      evidence: [`${stuck} messages are older than 30 minutes`],
      where: 'infra/server/files/postfix.cf and the relay of the server; `postqueue -p` tells the reason',
      check: '`postqueue -j` lists no message older than 30 minutes',
    },
  }];
}

function requestProblems(
  requests: Requests,
  since: (key: string) => number,
  now: number,
): Problem[] {
  const from = (key: string, longest: number) => Math.max(now - longest, since(key));
  const links = requests
    .faults('broken-link', now - day)
    .map((fault) => ({ fault, key: `link:${fault.host}${fault.path}` }))
    .filter(({ fault, key }) => fault.lastAt >= from(key, day))
    .map(({ fault, key }): Problem => ({
      key,
      text: `${fault.host}${fault.path} não existe, e uma página nossa leva até lá: ${whole(fault.count)} vezes em 24 h.`,
      fix: 'Corrija o link, ou crie um desvio para o endereço novo.',
      screen: 'acessos',
      target: {
        screen: 'acessos',
        kind: 'requests',
        host: fault.host,
        path: fault.path,
        cause: 'broken-link',
        from: from(key, day),
        to: now + 1,
      },
      issue: {
        title: `Broken link to ${fault.path}`,
        evidence: [
          `${fault.count} visitors of ${fault.from} followed it in 24 hours`,
          `Address: https://${fault.host}${fault.path}`,
        ],
        where: 'The page of the product that has this link; search for the address',
        check: 'The address answers 200 or 301, or no page links to it',
      },
    }));
  const failures = (['failed', 'late'] as const)
    .flatMap((cause) => requests
      .faults(cause, now - 15 * 60_000)
      .map((fault) => ({ fault, cause, key: `${cause}:${fault.host}${fault.path}` })))
    .filter(({ fault, key }) => fault.lastAt >= from(key, 15 * 60_000))
    .map(({ fault, cause, key }): Problem => ({
      key,
      text: `${fault.host}${fault.path} falhou ${whole(fault.count)} vezes em 15 min.`,
      fix: 'Abra os pedidos e veja o passo que falhou.',
      screen: 'acessos',
      target: {
        screen: 'acessos',
        kind: 'requests',
        host: fault.host,
        path: fault.path,
        cause,
        from: from(key, 15 * 60_000),
        to: now + 1,
      },
      issue: {
        title: `${fault.path} fails on ${fault.host}`,
        evidence: [
          `${fault.count} answers of the server were errors or did not come in time, in 15 minutes`,
        ],
        where:
          fault.host === siteNames.api
            ? 'apps/api/src: the route of this address'
            : 'apps/site/src/app: the page of this address',
        check: 'The address answers without an error for ten minutes',
      },
    }));
  return [...links, ...failures];
}

function serverMeasures(snapshot: PartialSnapshot, now: number): Problem[] {
  const {
    host, backup, nginx, jobs, pages, release,
  } = snapshot;
  const disk = host?.disks[0];
  const full = disk && disk.totalBytes > 0 ? (disk.usedBytes / disk.totalBytes) * 100 : null;
  const make = (
    family: ProblemFamily,
    key: string,
    text: string,
    fix: string,
    screen: string,
    issue: Problem['issue'],
    target: EvidenceTarget,
  ): Problem => ({
    key,
    text,
    fix,
    screen,
    issue,
    target,
    family,
  });
  return [
    ...(full !== null && full >= 80
      ? [
        make(
          'disk',
          'disk',
          `O disco está em ${whole(full)}%.`,
          'Com o disco cheio o banco para de gravar.',
          'servidor',
          {
            title: 'The disk of the server is almost full',
            evidence: [`${Math.round(full)}% in use`],
            where: '/var/lib/xnurse/backups, /opt/xnurse/releases, /var/log, and the database',
            check: 'The disk is below 80%',
          },
          { screen: 'servidor', kind: 'host', measure: 'disk' },
        ),
      ]
      : []),
    ...(backup !== undefined && (backup === null || now - backup.at > 2 * day)
      ? [
        make(
          'backup',
          'backup',
          backup === null
            ? 'Ainda não há cópia do banco.'
            : 'A última cópia do banco tem mais de dois dias.',
          'Faça uma cópia agora em PostgreSQL.',
          'postgresql',
          {
            title: 'The database has no recent copy',
            evidence: [
              backup === null
                ? 'No copy exists'
                : `The last one is from ${new Date(backup.at).toISOString()}`,
            ],
            where: 'infra/server/backup.sh and /etc/xnurse/backup.env',
            check: '`xnurse-backup.service` ends well, and a new copy exists',
          },
          { screen: 'postgresql', kind: 'backup' },
        ),
      ]
      : []),
    ...(nginx?.sites ?? [])
      .filter(({ certificateEnds }) => certificateEnds !== null && certificateEnds - now < 14 * day)
      .map(({ name, certificateEnds }) => make(
        'certificates',
        `certificate:${name}`,
        `O certificado de ${name} acaba em ${Math.max(0, Math.floor((certificateEnds! - now) / day))} dias.`,
        'Ele devia ter se renovado sozinho.',
        'nginx',
        {
          title: `The certificate of ${name} was not renewed`,
          evidence: [`It ends on ${new Date(certificateEnds!).toISOString()}`],
          where: 'infra/server/certificate.sh and certbot.timer',
          check: 'The certificate is valid for more than 14 days',
        },
        { screen: 'nginx', kind: 'host', host: name },
      )),
    ...(jobs?.failed ?? []).map((name) => make('jobs', `job:${name}`, `A tarefa ${name} falhou.`, 'Veja o log dela em Servidor, Tarefas.', 'servidor', {
      title: `The scheduled job ${name} failed`,
      evidence: ['Its last run ended with an error'],
      where: `infra/server/files/jobs and the job \`${name}\` of the API`,
      check: 'The next run of the job ends well',
    }, {
      screen: 'servidor', kind: 'job', job: name,
    })),
    ...(pages?.failures ?? []).map(({ path, reason }) => make(
      'pages',
      `page:${path}`,
      `A página ${path} não foi gerada: ${reason}.`,
      'A versão anterior continua no ar. O site tenta de novo a cada minuto.',
      'geral',
      {
        title: `The public page ${path} is not generated`,
        evidence: [`Reason: ${reason}`],
        where: 'apps/site/src/app and apps/site/src/lib/pages',
        check: 'The page leaves the list of failures',
      },
      { screen: 'problemas', kind: 'page', path },
    )),
    ...(release?.newest?.state === 'failed' || release?.newest?.state === 'refused'
      ? [
        make(
          'release',
          `release:${release.newest.commit ?? ''}`,
          'A versão nova não entrou no servidor.',
          'Veja os passos em Deploy.',
          'deploy',
          {
            title: `The release ${release.newest.commit?.slice(0, 8) ?? ''} did not enter the server`,
            evidence: [
              `State: ${release.newest.state}`,
              ...release.steps.slice(-3).map(({ text }) => text),
            ],
            where: 'infra/server/release.sh, and the change of this commit',
            check: 'A newer version of `main` is in use',
          },
          {
            screen: 'deploy', kind: 'release', commit: release.newest.commit, at: release.newest.at,
          },
        ),
      ]
      : []),
  ];
}

export type ProblemPorts = {
  units: readonly UnitView[];
  requests: Requests;
  /** What happened before this time belongs to a correction that is being checked. */
  since: (key: string) => number;
  /** Errors of the API that opened an incident (038/FR-006). */
  incidents: readonly Problem[];
  guarded: boolean;
};
export type PartialProblemPorts = {
  [K in keyof Omit<ProblemPorts, 'since'>]?: ProblemPorts[K] | undefined;
} & Pick<ProblemPorts, 'since'>;

/** Independent families are measured only when their own dependencies are fresh and known. */
export function observeProblems(
  snapshot: PartialSnapshot,
  ports: PartialProblemPorts,
): ProblemSample {
  const observed: ProblemFamily[] = [];
  const problems: Problem[] = [];
  const add = (family: ProblemFamily, found: readonly Problem[]) => {
    observed.push(family);
    problems.push(...found.map((problem) => ({ ...problem, family })));
  };
  const units = ports.units?.filter(({ key, state }) => key in serviceNames && state !== 'unknown'
    && ((key !== 'api' && key !== 'site') || snapshot.release !== undefined));
  units?.forEach((unit) => add(`service:${unit.key}`, serviceProblems([unit], snapshot.release)));
  const measures = serverMeasures(snapshot, snapshot.at);
  const measure = (family: ProblemFamily) => (
    measures.filter((problem) => problem.family === family));
  const disk = snapshot.host?.disks[0];
  if (disk && disk.totalBytes > 0) add('disk', measure('disk'));
  if (snapshot.backup !== undefined) add('backup', measure('backup'));
  if (snapshot.nginx !== undefined) add('certificates', measure('certificates'));
  if (snapshot.jobs !== undefined) add('jobs', measure('jobs'));
  if (snapshot.pages !== undefined && snapshot.pages !== null) add('pages', measure('pages'));
  if (snapshot.release !== undefined) add('release', measure('release'));
  if (snapshot.database?.queries) add('queries', queryProblems(snapshot.database));
  if (ports.requests !== undefined) {
    add('requests', requestProblems(ports.requests, ports.since, snapshot.at));
  }
  if (snapshot.mail !== undefined) add('mail', mailProblems(snapshot.mail, ports.units?.some(({ key, state }) => key === 'mail' && state !== 'active')));
  if (ports.incidents !== undefined) add('incidents', ports.incidents);
  if (ports.guarded !== undefined) {
    add('firewall', ports.guarded ? [] : [{
      key: 'guard',
      text: 'As regras do painel não alcançam o firewall.',
      fix: 'Rode o setup de novo. Os limites do nginx continuam.',
      screen: 'acessos',
      target: { screen: 'firewall', kind: 'firewall' },
      issue: {
        title: 'The panel cannot close an address in the firewall',
        evidence: ['The table xnurse_guard of nftables is missing'],
        where: 'infra/server/files/guard.nft and infra/server/panel/guard.ts',
        check: '`nft list table inet xnurse_guard` works',
      },
    }]);
  }
  return { at: snapshot.at, problems, observed: [...new Set(observed)] };
}

export function problemsOf(
  snapshot: Snapshot,
  {
    units, requests, since, incidents, guarded,
  }: ProblemPorts,
): Problem[] {
  return [...observeProblems(snapshot, {
    units, requests, since, incidents, guarded,
  }).problems];
}
