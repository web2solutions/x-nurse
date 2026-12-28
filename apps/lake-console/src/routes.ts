import type { Route } from './types';

function searchParam(name: string): string | undefined {
  const value = new URLSearchParams(window.location.search).get(name);
  if (value === null || value === '') {
    return undefined;
  }
  return value;
}

export function readRoute(): Route {
  const path = window.location.pathname;
  const locator = searchParam('locator');
  if (path === '/findings' || path === '/findings/alimentos') {
    if (locator === undefined) {
      return { name: 'findings', work: 'foods' };
    }
    return { name: 'findings', work: 'foods', locator };
  }
  if (path.startsWith('/findings/alimentos/')) {
    const sourceKey = decodeURIComponent(path.slice('/findings/alimentos/'.length));
    if (locator === undefined) {
      return { name: 'findings', work: 'foods', sourceKey };
    }
    return {
      name: 'findings',
      work: 'foods',
      sourceKey,
      locator,
    };
  }
  if (path === '/findings/traducao') {
    return { name: 'findings', work: 'language' };
  }
  if (path.startsWith('/findings/traducao/')) {
    return {
      name: 'findings',
      work: 'language',
      catalogFamily: decodeURIComponent(path.slice('/findings/traducao/'.length)),
    };
  }
  if (path.startsWith('/findings/')) {
    return { name: 'finding', id: path.slice('/findings/'.length) };
  }
  if (path.startsWith('/foods/')) {
    return { name: 'food', id: path.slice('/foods/'.length) };
  }
  if (path === '/runs') return { name: 'runs' };
  if (path === '/linhas' || path === '/linhas/gi') {
    return { name: 'rows', work: 'gi' };
  }
  if (path.startsWith('/linhas/gi/')) {
    return {
      name: 'rows', work: 'gi', sourceKey: decodeURIComponent(path.slice('/linhas/gi/'.length)),
    };
  }
  if (path === '/linhas/cho') {
    return { name: 'rows', work: 'cho' };
  }
  if (path.startsWith('/linhas/cho/')) {
    return {
      name: 'rows', work: 'cho', sourceKey: decodeURIComponent(path.slice('/linhas/cho/'.length)),
    };
  }
  if (path === '/linhas/confronto') {
    return { name: 'rows', work: 'confront' };
  }
  if (path.startsWith('/linhas/confronto/')) {
    return {
      name: 'rows',
      work: 'confront',
      sourceKey: decodeURIComponent(path.slice('/linhas/confronto/'.length)),
    };
  }
  if (path === '/sources') return { name: 'sources' };
  if (path === '/jobs') return { name: 'jobs' };
  if (path === '/evidence') return { name: 'evidence' };
  if (path === '/dados') return { name: 'catalog' };
  if (path.startsWith('/dados/')) {
    const parts = path.slice('/dados/'.length).split('/').map((part) => decodeURIComponent(part));
    const [zone, first, second, third] = parts;
    if (zone === 'export' && first !== undefined && second !== undefined) {
      return { name: 'catalog-export', family: first, row: second };
    }
    if (zone === 'export' && first !== undefined) {
      return { name: 'catalog-export', family: first };
    }
    if (zone === 'run' && first !== undefined && second === 'bronze' && third !== undefined && parts[4] !== undefined) {
      return {
        name: 'catalog-bronze', id: first, family: third, row: parts[4],
      };
    }
    if (zone === 'run' && first !== undefined && second === 'bronze' && third !== undefined) {
      return { name: 'catalog-bronze', id: first, family: third };
    }
    if (zone === 'run' && first !== undefined && second === 'silver' && third !== undefined) {
      return { name: 'catalog-silver', id: first, row: third };
    }
    if (zone === 'run' && first !== undefined && second === 'silver') {
      return { name: 'catalog-silver', id: first };
    }
    if (zone === 'run' && first !== undefined && second === 'quality' && third !== undefined) {
      return { name: 'catalog-quality', id: first, row: third };
    }
    if (zone === 'run' && first !== undefined && second === 'quality') {
      return { name: 'catalog-quality', id: first };
    }
    if (zone === 'run' && first !== undefined) {
      return { name: 'catalog-run', id: first };
    }
    if (zone === 'release' && first !== undefined && second === 'gold' && third !== undefined) {
      return { name: 'catalog-gold', id: first, row: third };
    }
    if (zone === 'release' && first !== undefined && second === 'gold') {
      return { name: 'catalog-gold', id: first };
    }
    if (zone === 'release' && first !== undefined && second === 'seed' && third !== undefined) {
      return { name: 'catalog-seed', id: first, seed: third };
    }
    if (zone === 'release' && first !== undefined) {
      return { name: 'catalog-release', id: first };
    }
    return { name: 'catalog' };
  }
  return { name: 'panel' };
}

export function go(path: string, setRoute: (route: Route) => void): void {
  window.history.pushState({}, '', path);
  setRoute(readRoute());
}

export function replacePath(path: string, setRoute: (route: Route) => void): void {
  window.history.replaceState({}, '', path);
  setRoute(readRoute());
}
