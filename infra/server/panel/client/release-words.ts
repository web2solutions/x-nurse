import type { Waiting } from '../release.ts';
import type { Tone } from './words.ts';

export const waiting: Readonly<Record<Waiting, readonly [string, Tone, string]>> = {
  current: ['Em dia', 'good', 'A versão mais nova da main está em uso.'],
  building: ['Esperando o GitHub', 'warn', 'O CI ainda não publicou o pacote desta versão.'],
  ready: ['Pronta', 'warn', 'O deploy automático está pausado. Use "Instalar agora".'],
  hour: ['Agendada', 'warn', 'Usa outro Bun e para o produto por segundos. Entra às 4h, ou use "Instalar agora".'],
  failed: ['Falhou', 'bad', 'O servidor tenta de novo no próximo minuto, até três vezes.'],
  refused: ['Recusada', 'bad', 'Não entra sozinha: falhou, ou você voltou a versão. Use "Instalar agora" para tentar.'],
  unreachable: ['Sem resposta', 'bad', 'O GitHub não respondeu na última consulta.'],
};

const steps: readonly (readonly [RegExp, string])[] = [
  [/^the package of (\w{8})\w* is the one that main built$/u, 'Pacote $1 conferido: foi feito pela main'],
  [/^the database is empty, so there is nothing to copy$/u, 'Banco vazio: não há o que copiar'],
  [/^a command stopped the site, so it stays stopped$/u, 'O site foi parado por um comando, e continua parado'],
  [/^the pages were not all made: start the site in the panel$/u, 'Nem todas as páginas foram feitas: inicie o site em Servidor'],
  [/^the database is ready$/u, 'Banco pronto'],
  [/^(\w{8})\w* is in use$/u, 'Versão $1 em uso'],
  [/^(\w{8})\w* is in use again$/u, 'Versão $1 em uso de novo'],
  [/^(\w{8})\w* is already in use$/u, 'A versão $1 já está em uso'],
  [/^the trial failed, and nothing in use changed$/u, 'O ensaio falhou, e nada em uso mudou'],
  [/^the new version does not work$/u, 'A versão nova não funciona'],
  [/^the former version is back in (\d+) s: (\w{8}).*$/u, 'A versão anterior ($2) voltou em $1 s'],
  [/^the first release failed, and nothing is in use$/u, 'A primeira versão falhou, e nada está em uso'],
  [/^the attestation does not match: the package was refused$/u, 'O pacote não veio da main, e foi recusado'],
  [/^the checksum does not match$/u, 'O pacote chegou alterado, e foi recusado'],
  [/^GitHub has not published the package of (\w{8})\w* yet$/u, 'O GitHub ainda não publicou o pacote $1'],
  [/^(\S+) was not downloaded:.*$/u, 'O pacote não foi baixado'],
  [/^less than 5 GB are free$/u, 'Faltam 5 GB livres no disco'],
  [/^another release is running$/u, 'Outro deploy está em curso'],
  [/^another setup is running$/u, 'A instalação do servidor está em curso'],
  [/^there is no former version$/u, 'Não há versão anterior'],
  [/^xnurse-release-migrate failed.*$/u, 'A preparação do banco falhou, e a versão em uso não mudou'],
  [/^xnurse-release-seed failed.*$/u, 'A atualização dos dados falhou, e a versão em uso não mudou'],
  [/^xnurse-release-backup failed.*$/u, 'A cópia do banco falhou, e a versão em uso não mudou'],
  [/^THE FORMER VERSION DID NOT COME BACK.*$/u, 'A VERSÃO ANTERIOR NÃO VOLTOU: o produto está fora do ar'],
];

/** The words of the command are in English, for its log. One that is not here is shown as it is. */
export function translate(text: string): string {
  const [pattern, words] = steps.find(([each]) => each.test(text)) ?? [];
  return pattern ? text.replace(pattern, words!) : text;
}
