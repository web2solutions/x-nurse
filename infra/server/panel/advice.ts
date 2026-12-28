import type { Snapshot } from './metrics.ts';
import { fields, siteNames, type NginxSettings } from './nginx-settings.ts';
import { limits } from './queries.ts';
import type { NginxView, QueryView, Traffic } from './views.ts';

/**
 * 035/AC-017.11, AC-017.12: what the measures of this server mean, in the words of the owner. Every
 * number comes from a reading. Without a measure that supports it, nothing is suggested.
 */
export type Advice = { use: string | null; suggest: number | null; why: string | null };
export type Problem = { text: string; fix: string };

const day = 24 * 60 * 60_000;
const whole = (value: number) => Math.round(value).toLocaleString('pt-BR');
const many = (count: number, one: string, more: string) => `${whole(count)} ${count === 1 ? one : more}`;
export const duration = (ms: number) => (
  ms < 1000 ? `${whole(Math.max(1, ms))} ms` : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
const megabytes = (blocks: number) => `${whole((blocks * 8192) / 1_048_576)} MB`;

/** Why a statement is slow, from its measures, and what makes it fast. */
export function reasonOf(query: QueryView): Problem {
  const table = query.tables[0] ?? 'a tabela';
  if (query.meanMs < limits.meanMs) {
    return query.maxMs >= limits.onceMs ? {
      text: `Quase sempre é rápida (${duration(query.meanMs)}), mas uma vez levou ${duration(query.maxMs)}.`,
      fix: 'Costuma ser espera por outra gravação ou o primeiro uso depois de reiniciar. Aja só se repetir.',
    } : {
      text: `Cada uma é rápida, mas ela se repete: ${many(query.calls, 'vez', 'vezes')}.`,
      fix: 'Pedir tudo de uma vez só, ou guardar a resposta por alguns segundos.',
    };
  }
  if (query.spills) {
    return {
      text: 'Ordena ou junta mais dados do que cabem na memória, e usa o disco.',
      fix: `Um índice em ${table} na ordem da lista, ou menos linhas de cada vez.`,
    };
  }
  if (query.blocksEach >= 1000 && query.blocksEach > query.rowsEach * 2) {
    return {
      text: `Percorre ${megabytes(query.blocksEach)} para usar ${many(query.rowsEach, 'linha', 'linhas')}.`,
      fix: `Falta um índice em ${table} nas colunas do filtro.`,
    };
  }
  if (query.rowsEach >= 1000) {
    return {
      text: `Traz ${whole(query.rowsEach)} linhas de cada vez.`,
      fix: 'Dividir em páginas, ou pedir só as colunas usadas.',
    };
  }
  return (query.diskPercent ?? 0) >= 20 ? {
    text: `${whole(query.diskPercent ?? 0)}% dos dados vieram do disco, e não da memória.`,
    fix: 'Melhora sozinha com o uso. Se continuar, o banco precisa de mais memória.',
  } : {
    text: 'Lê pouco, mas o cálculo ou a espera demora.',
    fix: 'Ver o plano dela em uma cópia do banco.',
  };
}

/** Limited visitors are people only while they are few: a robot is refused most of the time. */
const people = ({ limited, requests }: Pick<Traffic, 'limited' | 'requests'>) => (
  limited > 0 && limited <= requests / 5);

export function adviceOf(key: string, value: number, nginx: NginxView): Advice {
  const traffic = (site: keyof typeof siteNames) => (
    nginx.sites.find((each) => each.key === site)!.traffic);
  const { most } = fields.find((each) => each.key === key)!;
  const advice = (use: string | null, next = 0, why: string | null = null): Advice => (
    next > value && value < most ? { use, suggest: Math.min(next, most), why }
      : { use, suggest: null, why: next === 0 ? why : null });
  const refused = (seen: Pick<Traffic, 'limited' | 'requests'>, grows: boolean) => advice(
    seen.limited === 0 ? 'Ninguém foi barrado em 15 min.'
      : `${many(seen.limited, 'pedido barrado', 'pedidos barrados')} em 15 min.`,
    grows && people(seen) ? value * 2 : 0,
    (people(seen) && 'Parecem visitantes de verdade: foram poucos no meio de muitos aceitos.')
      || (seen.limited > 0 ? 'Parece robô: quase tudo foi barrado. Deixe como está.' : null),
  );
  const api = traffic('api');
  const slowest = Math.max(...nginx.sites.map((site) => site.traffic.slowestMs));
  const late = nginx.sites.reduce((sum, site) => sum + site.traffic.late, 0);
  switch (key) {
    case 'general.server': {
      const active = nginx.status?.active ?? 0;
      return advice(
        nginx.status && `Agora: ${whole(active)} de ${whole(value)}.`,
        active >= value * 0.7 ? value * 2 : 0,
        active >= value * 0.7 ? 'Está perto do limite: os próximos visitantes seriam recusados.' : null,
      );
    }
    case 'general.pages': case 'site.burst': case 'office.burst': {
      const [site, office] = [traffic('site'), traffic('office')];
      const seen = (key === 'site.burst' && site) || (key === 'office.burst' && office) || {
        limited: site.limited + office.limited, requests: site.requests + office.requests,
      };
      return refused(seen, key !== 'general.pages');
    }
    case 'general.api': case 'api.burst':
      return refused(
        { limited: api.limited - api.entryLimited, requests: api.requests },
        key === 'api.burst',
      );
    case 'general.entry': case 'api.entry':
      return advice(
        api.entryLimited === 0 ? 'Ninguém foi barrado em 15 min.'
          : `${many(api.entryLimited, 'tentativa barrada', 'tentativas barradas')} em 15 min.`,
        0,
        api.entryLimited === 0 ? null : 'Pode ser alguém testando senhas. Aumente só se um cliente reclamar.',
      );
    case 'general.size': case 'api.upload': {
      const large = nginx.sites.reduce((sum, site) => sum + site.traffic.tooLarge, 0);
      return advice(large === 0 ? 'Nada foi recusado por tamanho em 15 min.'
        : `${many(large, 'pedido recusado', 'pedidos recusados')} por tamanho em 15 min.`);
    }
    case 'general.answer':
      return advice(
        `Resposta mais lenta em 15 min: ${duration(slowest)}.`,
        late > 0 ? value + 30 : 0,
        late > 0 ? `${many(late, 'resposta passou', 'respostas passaram')} do tempo e o visitante viu erro.` : null,
      );
    case 'site.fails': case 'site.rest': {
      const failed = api.failed + traffic('site').failed;
      return advice(failed === 0 ? 'Nenhuma falha em 15 min.' : `${many(failed, 'falha', 'falhas')} em 15 min.`);
    }
    default:
      return advice(null);
  }
}

/** The fields with a suggestion, for the values in use. */
export function suggestionsOf(nginx: NginxView): { key: string; label: string; advice: Advice }[] {
  const inUse: NginxSettings = { ...nginx.defaults, ...nginx.settings };
  return fields.map(({ key, label }) => ({
    key, label, advice: adviceOf(key, Number(inUse[key]), nginx),
  })).filter(({ advice }) => advice.suggest !== null);
}

export function nginxProblems({ nginx, services, at: now }: Snapshot): Problem[] {
  if (services.nginx !== 'active' || nginx.status === null) {
    return [{ text: 'O nginx não responde.', fix: 'Entre no servidor pelo terminal: nenhum endereço abre.' }];
  }
  return [
    ...nginx.sites.flatMap(({
      key, name, traffic, certificateEnds,
    }) => [
      // The maintenance page answers 503, which is no failure.
      ...(traffic.failed > 0 && nginx.settings[`${key}.maintenance`] !== true ? [{
        text: `${name}: ${many(traffic.failed, 'pedido falhou', 'pedidos falharam')} no serviço em 15 min.`,
        fix: 'Veja em Servidor se o processo reiniciou.',
      }] : []),
      ...(certificateEnds !== null && certificateEnds - now < 14 * day ? [{
        text: `${name}: o certificado acaba em ${Math.max(0, Math.floor((certificateEnds - now) / day))} dias.`,
        fix: 'Ele devia ter se renovado sozinho. Confira o serviço certbot no servidor.',
      }] : []),
      ...(nginx.settings[`${key}.maintenance`] === true ? [{
        text: `${name} mostra a página de manutenção.`, fix: 'Desmarque abaixo para voltar a atender.',
      }] : []),
    ]),
    ...suggestionsOf(nginx).map(({ label, advice }) => ({
      text: `${label}: ${advice.why ?? ''}`, fix: `Use ${advice.suggest} no campo abaixo.`,
    })),
  ];
}

export function databaseProblems({
  database, backup, services, at: now,
}: Snapshot): Problem[] {
  const copy = backup !== null && now - backup.at < 2 * day ? [] : [{
    text: backup === null ? 'Ainda não há cópia do banco.' : 'A última cópia do banco tem mais de dois dias.',
    fix: 'Use o botão Fazer cópia agora. Todo dia às 6h UTC ela também é feita sozinha.',
  }];
  if (services.database !== 'active' || database === null) {
    return [{ text: 'O PostgreSQL não responde.', fix: 'Sem ele ninguém entra na conta.' }, ...copy];
  }
  const {
    active, idle, held, most,
  } = database.connections;
  const slow = database.queries?.slow.length ?? 0;
  return [
    ...(database.blocked > 0 ? [{
      text: `${many(database.blocked, 'sessão espera', 'sessões esperam')} por outra gravação.`,
      fix: 'Passa sozinho em segundos. Se ficar, reinicie a API em Servidor.',
    }] : []),
    ...(database.longestSeconds >= 30 ? [{
      text: `Uma consulta roda há ${database.longestSeconds} s.`, fix: 'Se não acabar, reinicie a API em Servidor.',
    }] : []),
    ...(active + idle + held >= most * 0.8 ? [{
      text: `${active + idle + held} de ${most} conexões em uso.`,
      fix: 'Perto do limite, a API passa a recusar pedidos. Reinicie a API para soltar as paradas.',
    }] : []),
    ...(slow > 0 ? [{
      text: many(slow, 'consulta lenta', 'consultas lentas'), fix: 'A causa e a correção de cada uma estão abaixo.',
    }] : []),
    ...copy,
  ];
}

export function serverProblems({
  host, processes, services, cache, pages, at: now,
}: Snapshot): Problem[] {
  const share = (used: number, total: number) => (total === 0 ? 0 : (used / total) * 100);
  const [disk] = host.disks;
  const memory = share(host.memory.usedBytes, host.memory.totalBytes);
  const full = share(disk?.usedBytes ?? 0, disk?.totalBytes ?? 0);
  return [
    ...((host.load[2] ?? 0) > Math.max(1, host.perCore.length) ? [{
      text: 'Há mais trabalho do que núcleos nos últimos 15 minutos.', fix: 'Se continuar por horas, o servidor ficou pequeno.',
    }] : []),
    ...(memory >= 90 ? [{
      text: `A memória está em ${whole(memory)}%.`, fix: 'Reinicie a API, sem derrubar conexões, para soltar memória.',
    }] : []),
    ...(full >= 80 ? [{
      text: `O disco está em ${whole(full)}%.`, fix: 'Com o disco cheio o banco para de gravar. Aumente o disco.',
    }] : []),
    ...(services.cache !== 'active' || cache === null ? [{
      text: 'O Redis não responde.', fix: 'O produto continua, mais lento: a API lê do banco. Ele volta sozinho; se não voltar, rode o setup de novo.',
    }] : []),
    ...(cache !== null && cache.dropped > 0 && cache.usedBytes >= cache.mostBytes * 0.9 ? [{
      text: 'O Redis está cheio e solta respostas antes da hora.', fix: 'Aumente maxmemory em infra/server/files/redis.conf.',
    }] : []),
    ...(pages !== null && pages.failures.length > 0 ? [{
      text: `${many(pages.failures.length, 'página do site não foi gerada', 'páginas do site não foram geradas')}: ${pages.failures[0]!.path}, ${pages.failures[0]!.reason}.`,
      fix: 'A versão anterior de cada uma continua no ar. O site tenta de novo a cada minuto.',
    }] : []),
    ...(pages !== null && pages.running === null && now - (pages.endedAt ?? 0) > 2 * day ? [{
      text: 'As páginas do site não são geradas há mais de dois dias.', fix: 'Abra Site no backoffice e use Gerar tudo.',
    }] : []),
    ...processes.filter(({ status }) => status !== 'online').map(({ name, id }) => ({
      text: `O processo ${name} ${id} não está no ar.`, fix: 'Use Iniciar ou Reiniciar no serviço dele.',
    })),
  ];
}

/** 035/AC-017.19: how many visitors the server holds, and what stopped it from holding more. */
export function loadProblems({ load }: Snapshot): Problem[] {
  const run = load.now ?? load.history[0];
  if (!run) {
    return [];
  }
  if (load.now) {
    return [{ text: 'Um teste está em andamento.', fix: 'Ele para sozinho se as páginas ficarem lentas. Você também pode parar.' }];
  }
  if (run.end === 'busy') {
    return [{ text: 'O último teste não começou: havia um deploy ou uma cópia em curso.', fix: 'Dispare de novo no GitHub.' }];
  }
  if (run.end === 'broken') {
    return [{ text: 'O último teste foi interrompido.', fix: 'Veja se o servidor reiniciou, e dispare de novo no GitHub.' }];
  }
  const failed = run.steps.find(({ held }) => !held);
  if (!failed) {
    return [];
  }
  const held = run.steps.filter((step) => step.held).at(-1);
  const text = `${held ? `Aguenta ${whole(held.visitors)} visitantes ao mesmo tempo.` : 'Não aguentou nem o primeiro degrau.'} `
    + `Com ${whole(failed.visitors)}, ${failed.failed / failed.requests > 0.05 ? 'pedidos falharam'
      : `as páginas passaram de ${duration(failed.slowMs)}`}.`;
  if (failed.memoryPercent >= 90) {
    return [{ text, fix: 'O limite é a memória: o próximo passo é um servidor com mais memória.' }];
  }
  if (failed.cpuPercent >= 85) {
    const { site, api } = failed.parts;
    return [{
      text,
      fix: site >= api
        ? 'O limite é o processador, e o site é o mais lento: veja em Site, no backoffice, se as páginas estão prontas antes de aumentar o servidor.'
        : 'O limite é o processador, e a API é a mais lenta: veja as consultas lentas em PostgreSQL antes de aumentar o servidor.',
    }];
  }
  return [{ text, fix: 'Há processador e memória livres: o limite é uma espera. Veja as consultas lentas em PostgreSQL.' }];
}
