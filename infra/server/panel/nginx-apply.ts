import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, readFileSync, renameSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import {
  defaultsOf, onlyValid, problemOf, render, siteNames, type NginxSettings,
} from './nginx-settings.ts';
import NginxChange from './nginx-change.ts';

const kept = '/etc/xnurse/nginx.json';
const templates = '/usr/local/lib/xnurse/nginx';
const places: Readonly<Record<string, string>> = {
  'xnurse-proxy': '/etc/nginx/snippets',
  'xnurse-server': '/etc/nginx/snippets',
  'xnurse-upstreams': '/etc/nginx/conf.d',
  'xnurse-limits': '/etc/nginx/conf.d',
  ...Object.fromEntries(Object.values(siteNames).map((name) => [name, '/etc/nginx/sites-enabled'])),
};

const former = (): NginxSettings => {
  try {
    return onlyValid(JSON.parse(readFileSync(kept, 'utf8')));
  } catch {
    return {};
  }
};

function replace(file: string, text: string): void {
  writeFileSync(`${file}.new`, text, { mode: 0o644 });
  renameSync(`${file}.new`, file);
}

const works = (program: string, ...values: string[]) => (
  spawnSync(program, values, { stdio: ['ignore', 'ignore', 'inherit'] }).status === 0
);

/** The setup asks for the files, and puts them in place by itself. */
function make(source: string, target: string): void {
  const settings = former();
  mkdirSync(target, { recursive: true });
  Object.keys(places).forEach((name) => writeFileSync(
    path.join(target, `${name}.conf`),
    render(name, readFileSync(path.join(source, `${name}.conf`), 'utf8'), settings),
  ));
}

/** The panel asks for other values: tested, used, and checked, or the former files come back. */
async function apply(text: string): Promise<string | null> {
  let input: unknown;
  try { input = JSON.parse(text); } catch {
    return 'Os ajustes recebidos não são um JSON válido. Nenhuma alteração foi feita.';
  }
  const change = NginxChange.read(input);
  if (!change.ok) return change.message;
  let persisted: unknown;
  try {
    persisted = existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf8')) : {};
  } catch {
    return 'Não foi possível ler os ajustes atuais. Nenhuma alteração foi feita.';
  }
  const problem = problemOf(persisted);
  if (problem) return 'Os ajustes salvos não são válidos. Nenhuma alteração foi feita.';
  const settings = change.value.next;
  let files: { file: string; before: string; after: string }[];
  try {
    // Read and render the complete template set before the first active configuration write.
    const sources = new Map(Object.keys(places).map((name) => (
      [name, readFileSync(path.join(templates, `${name}.conf`), 'utf8')] as const)));
    const source = (name: string) => {
      const found = sources.get(name);
      if (found === undefined) throw new Error('The installed nginx template is missing.');
      return found;
    };
    // actions.ts holds xnurse-setup.lock across this comparison and every subsequent write/reload.
    const defaults = defaultsOf(source);
    const conflict = NginxChange.conflict(change.value, { ...defaults, ...onlyValid(persisted) });
    if (conflict) return conflict;
    files = Object.entries(places)
      .map(([name, directory]) => ({ name, file: path.join(directory, `${name}.conf`) }))
      // A name without its certificate is not published yet.
      .filter(({ file }) => existsSync(file))
      .map(({ name, file }) => ({
        file, before: readFileSync(file, 'utf8'), after: render(name, source(name), settings),
      }));
  } catch {
    return 'Os modelos de configuração do nginx não são válidos ou não puderam ser lidos. Nenhuma alteração foi feita.';
  }
  const goBack = () => files.forEach(({ file, before }) => replace(file, before));
  files.forEach(({ file, after }) => replace(file, after));
  if (!works('/usr/sbin/nginx', '-tq')) {
    goBack();
    return 'O nginx recusou os valores. Os anteriores continuam em uso.';
  }
  const answers = async () => {
    await Bun.sleep(500);
    return fetch('http://127.0.0.1:8081/nginx-status', { signal: AbortSignal.timeout(3000) })
      .then(({ ok }) => ok, () => false);
  };
  if (!works('/usr/bin/systemctl', 'reload', 'nginx') || !await answers()) {
    goBack();
    works('/usr/bin/systemctl', 'reload-or-restart', 'nginx');
    return 'O nginx não respondeu com os valores novos. Os anteriores voltaram.';
  }
  replace(kept, `${JSON.stringify(settings, null, 2)}\n`);
  return null;
}

const [command, first = '', second = ''] = process.argv.slice(2);
if (command === 'make') {
  make(first, second);
} else if (command === 'apply') {
  const problem = await apply(first);
  if (problem) {
    process.stderr.write(`${problem}\n`);
    process.exitCode = 1;
  }
} else {
  process.stderr.write('usage: nginx-apply make TEMPLATES TARGET | apply SETTINGS\n');
  process.exitCode = 2;
}
