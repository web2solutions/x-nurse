import type { ContentGroup } from '@x-nurse/contracts';
import { locales } from '@x-nurse/i18n';
import { catalog, productHref, sectionOf } from '../catalog';
import { compareHref } from '../compare';
import { publishedDomains } from '../domain-guides';
import { publishedArticles, suggestedPairs } from '../editorial';
import { loadFrame } from '../frame';
import SiteLocale from '../site-locale';
import { bodyExercises } from '../training-scenes';
import type { PageAddress, PageList } from './static-pages';

const everything = '*';
const compounds: ContentGroup[] = ['catalog', 'stacks', 'harm', 'pairs', 'recommendations'];

/** The pages that exist whatever is published, and what each one shows. */
const fixed: Record<string, string[]> = {
  '/': [everything],
  '/sobre': [],
  '/busca': [],
  '/calculadoras': ['catalog'],
  '/guia/reconstituicao': ['catalog'],
  '/glossario': ['editorial:term'],
  '/termos': ['legal:terms'],
  '/privacidade': ['legal:privacy'],
};

/** Changes whenever a published value that the lists carry changes. */
const versionOf = (value: unknown): string => {
  let hash = 0;
  const text = JSON.stringify(value);
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(31, hash) + text.charCodeAt(index);
  }
  return `${text.length}-${Math.abs(hash).toString(36)}`;
};

const list = (path: string, groups: string[]): PageAddress => ({ path, groups, version: null });

/** Every public page with what it shows (039/FR-001). A failed read fails the whole list. */
export default async function readPageList(): Promise<PageList> {
  const [products, categories, stacks, foods, exercises, programs, articles, domains, frame] = (
    await Promise.all([
      catalog.publicProducts(),
      catalog.publicCategories(),
      catalog.publicStacks(),
      catalog.publicFoods(),
      catalog.publicExerciseCatalog(),
      catalog.publicProgramCatalog(),
      publishedArticles(),
      publishedDomains(),
      loadFrame(),
    ]));
  const listed = products.filter(({ type }) => sectionOf(type));
  const curated = await Promise.all(categories.map(async ({ id, slug }) => {
    const own = listed.find(({ categoryId }) => categoryId === id);
    if (!own) return [];
    const base = sectionOf(own.type)!.href;
    return (await suggestedPairs(slug))
      .map(({ first, second }) => compareHref([first.slug, second.slug], base));
  }));
  const pages: PageAddress[] = [
    ...Object.entries(fixed).map(([path, groups]) => list(path, groups)),
    ...frame.catalogs.map(({ href }) => list(
      href, (
        { '/alimentos': ['nutrition', 'catalog'], '/stacks': ['stacks', 'catalog'] }[href]
        ?? compounds),
    )),
    ...(exercises.exercises.length > 0 ? [list('/exercicios', ['training'])] : []),
    ...(programs.programs.length > 0 ? [list('/programas', ['training'])] : []),
    ...(frame.guide ? [list('/guia', [everything])] : []),
    ...(frame.news ? [list('/noticias', ['editorial:news'])] : []),
    ...domains.filter(({ ready }) => ready).map(({ href }) => list(href, [everything])),
    ...listed.map((product) => ({
      path: productHref(product), groups: compounds, version: versionOf(product),
    })),
    ...listed.filter(({ type }) => type === 'peptide').map((product) => ({
      path: `/peptideos/texto/${encodeURIComponent(product.slug)}.json`,
      groups: ['catalog'],
      version: versionOf(product),
    })),
    ...curated.flat().map((path) => ({
      path, groups: ['catalog', 'pairs'], version: versionOf(path),
    })),
    ...stacks.map((stack) => ({
      path: `/stacks/${stack.slug}`, groups: ['stacks', 'catalog'], version: versionOf(stack),
    })),
    ...foods.map((food) => ({
      path: `/alimentos/${encodeURIComponent(food.id)}`,
      groups: ['nutrition', 'catalog'],
      version: versionOf(food),
    })),
    ...bodyExercises(exercises).map((exercise) => ({
      path: exercise.href, groups: ['training'], version: versionOf(exercise),
    })),
    ...programs.programs.map((program) => ({
      path: `/programas/${encodeURIComponent(program.id)}`,
      groups: ['training'],
      version: versionOf(program),
    })),
    ...articles.map((article) => ({
      path: `/guia/${article.slug}`,
      groups: ['editorial:article', 'recommendations', 'catalog'],
      version: versionOf(article),
    })),
  ];
  // The language is in the address (032/FR-004), so each page is one file for each language. A
  // structure has no words, and one file serves both.
  const all: PageAddress[] = [
    ...locales.flatMap((locale) => pages.map((page) => ({
      ...page, path: SiteLocale.publicPath(locale, page.path),
    }))),
    ...listed.filter(({ index }) => index?.hasStructure).map((product) => ({
      path: `/molecula/${product.slug}`, groups: ['catalog'], version: versionOf(product),
    })),
  ];
  // An address that two lists give, such as a comparison of two categories, is one page.
  return {
    pages: [...new Map(all.map((page) => [page.path, page])).values()],
    frame: JSON.stringify(frame),
  };
}
