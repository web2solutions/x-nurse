/**
 * How each address of a host is served, read from the file of nginx in use (035/AC-017.8).
 * Nothing is written by hand: what the screen shows is what nginx was told.
 */
export type RouteHow = 'files' | 'program' | 'redirect' | 'refused';
export type RouteView = {
  /** As nginx has it: the modifier and the pattern of the location. */
  address: string;
  how: RouteHow;
  /** The directory or the files, the program, the other address, or the code of the refusal. */
  to: string;
  cache: string | null;
};

type Block = { words: string[]; blocks: Block[]; lines: string[][] };

const programs: Readonly<Record<string, string>> = { xnurse_api: 'API', '127.0.0.1:8090': 'Painel' };

/** Quoted text stays whole, so a brace of a pattern opens no block. */
const tokensOf = (text: string): string[] => (
  text.match(/#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[{};]|[^\s{};"'#]+/gu) ?? []
).filter((token) => !token.startsWith('#'));

function parse(text: string): Block {
  const root: Block = { words: [], blocks: [], lines: [] };
  const open = [root];
  let words: string[] = [];
  tokensOf(text).forEach((token) => {
    const here = open.at(-1)!;
    if (token === '{') {
      const block: Block = { words, blocks: [], lines: [] };
      here.blocks.push(block);
      open.push(block);
      words = [];
    } else if (token === '}') {
      if (open.length > 1) open.pop();
      words = [];
    } else if (token === ';') {
      here.lines.push(words);
      words = [];
    } else {
      words.push(token.replace(/^(["'])(.*)\1$/u, '$2'));
    }
  });
  return root;
}

const valuesOf = (block: Block, name: string) => (
  block.lines.find(([first]) => first === name)?.slice(1));

function cacheOf(block: Block): string | null {
  const header = block.lines.find(([first, name]) => first === 'add_header' && name === 'Cache-Control');
  return header?.[2] ?? null;
}

function routeOf(block: Block, root: string): RouteView {
  const address = block.words.slice(1).join(' ');
  const cache = cacheOf(block);
  const proxy = valuesOf(block, 'proxy_pass')?.[0];
  if (proxy) {
    const name = proxy.replace(/^https?:\/\//u, '');
    return {
      address, how: 'program', to: programs[name] ?? name, cache,
    };
  }
  const [code = '', target] = valuesOf(block, 'return') ?? [];
  if (/^3\d\d$/u.test(code)) {
    return {
      address, how: 'redirect', to: target ?? code, cache,
    };
  }
  if (/^[45]\d\d$/u.test(code)) {
    return {
      address, how: 'refused', to: code, cache,
    };
  }
  const own = valuesOf(block, 'alias')?.[0] ?? valuesOf(block, 'root')?.[0];
  const tried = valuesOf(block, 'try_files')?.filter((each) => !each.startsWith('='));
  const from = own ?? root;
  return {
    address,
    how: 'files',
    to: tried ? tried.map((each) => `${from}${each}`).join(', ') : from,
    cache,
  };
}

/** The locations of the server that answers for `host`, in the order of the file. */
export function routesOf(text: string, host: string): RouteView[] {
  const server = parse(text).blocks.find((block) => (
    block.words[0] === 'server' && valuesOf(block, 'server_name')?.includes(host)
    && block.blocks.length > 0));
  if (!server) return [];
  const root = valuesOf(server, 'root')?.[0] ?? '';
  const walk = (block: Block, inherited: string): RouteView[] => block.blocks
    .filter((each) => each.words[0] === 'location')
    .flatMap((each) => {
      // What only another location reaches is no address of a visitor.
      if (each.lines.some(([first]) => first === 'internal') || each.words[1]?.startsWith('@')) {
        return [];
      }
      const own = valuesOf(each, 'root')?.[0] ?? inherited;
      // A location that only holds others has no answer of its own unless it says one.
      return [...walk(each, own), routeOf(each, own)];
    });
  return walk(server, root);
}
