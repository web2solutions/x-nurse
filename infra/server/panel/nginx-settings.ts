/** What the owner may change in nginx (035/AC-017.9): numbers with limits, and maintenance. */
export type NginxSettings = Record<string, number | boolean>;

type Field = {
  key: string; file: string; label: string; unit: string; least: number; most: number; at: RegExp;
  /** What it does for a visitor, and what a higher number changes (035/AC-017.12). */
  does: string;
};

export const siteNames = {
  site: 'x-coach.app', api: 'api.x-coach.app', office: 'office.x-coach.app', panel: 'painel.x-coach.app',
} as const;
export type SiteKey = keyof typeof siteNames;

const field = (
  key: string,
  file: string,
  label: string,
  unit: string,
  [least, most]: readonly [number, number],
  at: RegExp,
  does: string,
): Field => ({
  key, file, label, unit, least, most, at, does,
});

/** A pattern has the text before and after the number. The minimums keep the panel open. */
export const fields: readonly Field[] = [
  field(
    'general.keepalive',
    'xnurse-limits',
    'Conexão parada',
    's',
    [5, 120],
    /(keepalive_timeout )\d+(s;)/gu,
    'Quanto a conexão de quem já abriu a página fica pronta para o próximo clique. Mais tempo: cliques mais rápidos e mais conexões abertas.',
  ),
  field(
    'general.header',
    'xnurse-limits',
    'Espera do cabeçalho',
    's',
    [5, 60],
    /(client_header_timeout )\d+(s;)/gu,
    'Quanto o servidor espera o começo de um pedido. Protege contra quem abre conexões e não diz nada.',
  ),
  field(
    'general.body',
    'xnurse-limits',
    'Espera do corpo',
    's',
    [5, 120],
    /(client_body_timeout )\d+(s;)/gu,
    'Quanto espera entre partes de um envio. Mais tempo ajuda quem manda foto em internet ruim.',
  ),
  field(
    'general.send',
    'xnurse-limits',
    'Espera do envio',
    's',
    [5, 120],
    /(send_timeout )\d+(s;)/gu,
    'Quanto espera o visitante receber a próxima parte da resposta. Mais tempo ajuda internet ruim.',
  ),
  field(
    'general.size',
    'xnurse-limits',
    'Tamanho máximo do pedido',
    'MB',
    [1, 8],
    /(client_max_body_size )\d+(m;)/gu,
    'O maior pedido aceito, fora fotos e exames. Acima disso o visitante vê erro.',
  ),
  field(
    'general.visitor',
    'xnurse-server',
    'Conexões por visitante',
    '',
    [10, 500],
    /(limit_conn network )\d+(;)/gu,
    'Quantas conexões a mesma rede pode abrir juntas. Uma empresa ou academia inteira conta como um visitante.',
  ),
  field(
    'general.server',
    'xnurse-server',
    'Conexões no total',
    '',
    [100, 5000],
    /(limit_conn server )\d+(;)/gu,
    'Quantas conexões o servidor atende ao mesmo tempo, de todos os visitantes.',
  ),
  field(
    'general.pages',
    'xnurse-limits',
    'Páginas por visitante',
    'por s',
    [5, 500],
    /(zone=pages:10m rate=)\d+(r\/s;)/gu,
    'O ritmo contínuo de páginas para a mesma rede. O que passa disso usa a folga dos pedidos em rajada.',
  ),
  field(
    'general.api',
    'xnurse-limits',
    'Pedidos à API por visitante',
    'por s',
    [5, 500],
    /(zone=api:10m rate=)\d+(r\/s;)/gu,
    'O ritmo contínuo de pedidos do aplicativo para a mesma rede. O que passa usa a folga da API.',
  ),
  field(
    'general.entry',
    'xnurse-limits',
    'Tentativas de entrada por visitante',
    'por min',
    [10, 300],
    /(zone=entry:10m rate=)\d+(r\/m;)/gu,
    'Quantas vezes a mesma rede pode tentar entrar ou trocar senha. Menos: mais seguro contra quem testa senhas.',
  ),
  field(
    'general.connect',
    'xnurse-proxy',
    'Espera para ligar ao serviço',
    's',
    [1, 10],
    /(proxy_connect_timeout )\d+(s;)/gu,
    'Quanto espera um processo aceitar o pedido antes de tentar o outro. Menos: troca mais rápida quando um cai.',
  ),
  field(
    'general.answer',
    'xnurse-proxy',
    'Espera da resposta do serviço',
    's',
    [40, 300],
    /(proxy_read_timeout )\d+(s;)/gu,
    'Quanto espera a API ou o site responder. Depois disso o visitante vê erro.',
  ),
  field(
    'site.burst',
    siteNames.site,
    'Pedidos em rajada',
    '',
    [10, 1000],
    /(zone=pages burst=)\d+( )/gu,
    'A folga para quem abre muitas páginas de uma vez. Acima dela o visitante vê erro por alguns segundos.',
  ),
  field(
    'site.fails',
    'xnurse-upstreams',
    'Falhas até pausar a instância',
    '',
    [1, 20],
    /(max_fails=)\d+( )/gu,
    'Quantos erros seguidos tiram um processo da fila. Vale para o site e para a API.',
  ),
  field(
    'site.rest',
    'xnurse-upstreams',
    'Pausa da instância',
    's',
    [1, 60],
    /(fail_timeout=)\d+(s;)/gu,
    'Quanto tempo esse processo descansa antes de receber pedidos de novo.',
  ),
  field(
    'api.burst',
    siteNames.api,
    'Pedidos em rajada',
    '',
    [10, 1000],
    /(zone=api burst=)\d+( )/gu,
    'A folga para uma tela do aplicativo que faz vários pedidos juntos. Acima dela a tela falha.',
  ),
  field(
    'api.entry',
    siteNames.api,
    'Entradas em rajada',
    '',
    [5, 100],
    /(zone=entry burst=)\d+( )/gu,
    'A folga de tentativas de entrada seguidas, como uma família na mesma rede.',
  ),
  field(
    'api.upload',
    siteNames.api,
    'Tamanho máximo do envio de arquivo',
    'MB',
    [1, 8],
    /(client_max_body_size )\d+(m;)/gu,
    'O maior arquivo aceito em exames, fotos de progresso e estoque.',
  ),
  field(
    'office.burst',
    siteNames.office,
    'Pedidos em rajada',
    '',
    [10, 1000],
    /(zone=pages burst=)\d+( )/gu,
    'A folga para quem abre muitas telas do backoffice de uma vez.',
  ),
];

/** The general fields, by what the owner wants to change. */
export const topics: readonly (readonly [string, readonly string[]])[] = [
  ['Quanto cada visitante pode pedir', ['general.pages', 'general.api', 'general.entry', 'general.visitor']],
  ['Quanto o servidor aguenta', ['general.server', 'general.size']],
  ['Quanto tempo esperar', ['general.answer', 'general.connect', 'general.keepalive', 'general.header',
    'general.body', 'general.send']],
];

/** The panel has none: the owner would close the only door that opens it again. */
export const pausable: readonly SiteKey[] = ['site', 'api', 'office'];

const maintenanceKeys = pausable.map((name) => `${name}.maintenance`);

/** The first thing that is wrong, for the owner, or null. */
export function problemOf(settings: unknown): string | null {
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) {
    return 'Os valores não chegaram.';
  }
  const wrong = Object.entries(settings).find(([key, value]) => {
    const known = fields.find((each) => each.key === key);
    return known
      ? !(Number.isInteger(value) && value >= known.least && value <= known.most)
      : !(maintenanceKeys.includes(key) && typeof value === 'boolean');
  });
  if (!wrong) {
    return null;
  }
  const known = fields.find(({ key }) => key === wrong[0]);
  return known ? `${known.label}: use um número de ${known.least} a ${known.most}.`
    : 'Um dos valores não existe.';
}

/** What this version does not know is left out, so that the setup never stops. */
export function onlyValid(settings: unknown): NginxSettings {
  return settings === null || typeof settings !== 'object' ? {}
    : Object.fromEntries(Object.entries(settings)
      .filter(([key, value]) => problemOf({ [key]: value }) === null)) as NginxSettings;
}

const maintenance = `
  # 035/AC-017.9: chosen in the panel. The checks of a release do not pass here.
  error_page 503 @maintenance;
  return 503;
  location @maintenance {
    internal;
    default_type "text/html; charset=utf-8";
    add_header Retry-After 300 always;
    add_header Cache-Control no-store always;
    return 503 "<!doctype html><html lang=\\"pt-BR\\"><meta name=\\"viewport\\" content=\\"width=device-width\\"><title>Em manutenção</title><h1>Voltamos em instantes</h1><p>O serviço está em manutenção.</p></html>";
  }
`;

/** A file of nginx, with the values of the owner in place of the ones of the repository. */
export function render(file: string, text: string, settings: NginxSettings): string {
  const changed = fields.filter((each) => each.file === file && each.key in settings).reduce(
    (result, { key, at }) => result.replace(at, `$1${Number(settings[key])}$2`),
    text,
  );
  const paused = pausable.some((name) => (
    siteNames[name] === file && settings[`${name}.maintenance`] === true));
  return paused ? changed.replace(
    `\n  server_name ${file};\n`,
    `\n  server_name ${file};\n${maintenance}`,
  ) : changed;
}

/** The values of the repository, read from its files. */
export function defaultsOf(read: (file: string) => string): NginxSettings {
  return Object.fromEntries([
    ...fields.map(({ key, file, at }) => {
      const found = [...read(file).matchAll(new RegExp(at.source, 'gu'))][0];
      if (!found) {
        throw new Error(`${key} is not in ${file}`);
      }
      return [key, Number(/\d+$/u.exec(found[0].slice(0, found[0].length - found[2]!.length))![0])];
    }),
    ...maintenanceKeys.map((key) => [key, false]),
  ]) as NginxSettings;
}
