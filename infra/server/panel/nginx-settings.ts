/** What the owner may change in nginx (035/AC-017.9): numbers with limits, and maintenance. */
export type NginxSettings = Record<string, number | boolean>;

type Field = {
  key: string; file: string; label: string; unit: string; least: number; most: number; at: RegExp;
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
): Field => ({
  key, file, label, unit, least, most, at,
});

/** A pattern has the text before and after the number. The minimums keep the panel open. */
export const fields: readonly Field[] = [
  field('general.keepalive', 'xnurse-limits', 'Conexão parada', 's', [5, 120], /(keepalive_timeout )\d+(s;)/gu),
  field('general.header', 'xnurse-limits', 'Espera do cabeçalho', 's', [5, 60], /(client_header_timeout )\d+(s;)/gu),
  field('general.body', 'xnurse-limits', 'Espera do corpo', 's', [5, 120], /(client_body_timeout )\d+(s;)/gu),
  field('general.send', 'xnurse-limits', 'Espera do envio', 's', [5, 120], /(send_timeout )\d+(s;)/gu),
  field('general.size', 'xnurse-limits', 'Tamanho máximo do pedido', 'MB', [1, 8], /(client_max_body_size )\d+(m;)/gu),
  field('general.visitor', 'xnurse-server', 'Conexões por visitante', '', [10, 500], /(limit_conn visitor )\d+(;)/gu),
  field('general.server', 'xnurse-server', 'Conexões no total', '', [100, 5000], /(limit_conn server )\d+(;)/gu),
  field('general.pages', 'xnurse-limits', 'Páginas por visitante', 'por s', [5, 500], /(zone=pages:10m rate=)\d+(r\/s;)/gu),
  field('general.api', 'xnurse-limits', 'Pedidos à API por visitante', 'por s', [5, 500], /(zone=api:10m rate=)\d+(r\/s;)/gu),
  field('general.entry', 'xnurse-limits', 'Tentativas de entrada por visitante', 'por min', [10, 300], /(zone=entry:10m rate=)\d+(r\/m;)/gu),
  field('general.connect', 'xnurse-proxy', 'Espera para ligar ao serviço', 's', [1, 10], /(proxy_connect_timeout )\d+(s;)/gu),
  field('general.answer', 'xnurse-proxy', 'Espera da resposta do serviço', 's', [40, 300], /(proxy_read_timeout )\d+(s;)/gu),
  field('site.burst', siteNames.site, 'Pedidos em rajada', '', [10, 1000], /(zone=pages burst=)\d+( )/gu),
  field('site.fails', 'xnurse-upstreams', 'Falhas até pausar a instância', '', [1, 20], /(max_fails=)\d+( )/gu),
  field('site.rest', 'xnurse-upstreams', 'Pausa da instância', 's', [1, 60], /(fail_timeout=)\d+(s;)/gu),
  field('api.burst', siteNames.api, 'Pedidos em rajada', '', [10, 1000], /(zone=api burst=)\d+( )/gu),
  field('api.entry', siteNames.api, 'Entradas em rajada', '', [5, 100], /(zone=entry burst=)\d+( )/gu),
  field('api.upload', siteNames.api, 'Tamanho máximo do envio de arquivo', 'MB', [1, 8], /(client_max_body_size )\d+(m;)/gu),
  field('office.burst', siteNames.office, 'Pedidos em rajada', '', [10, 1000], /(zone=pages burst=)\d+( )/gu),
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
