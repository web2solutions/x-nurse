import type { ReactNode } from 'react';
import {
  Apple, BookOpen, CalendarClock, ChefHat, ClipboardList, Coins, Dumbbell, FileText, FlaskConical,
  Gauge, Globe, HandCoins, Layers, Leaf, MessageSquare, Newspaper, Package, Pill, Scale, ScrollText,
  Stethoscope, Syringe, Tags, Trash2, UserCog, Users,
} from 'lucide-react';
import type { OperatorNavGroup } from '@x-nurse/ui';
import type { OfficeLanguage } from './language';

export type OperatorRole = 'super admin' | 'catalog editor' | 'support' | 'affiliate finance';

type AreaGroup =
  | 'Clientes'
  | 'Nutrição'
  | 'Farmacologia'
  | 'Medicina esportiva'
  | 'Controle de danos'
  | 'Publicação'
  | 'Operação';

type Area = {
  href: string;
  label: string;
  /** The English label (003/FR-023). */
  labelEn: string;
  icon: ReactNode;
  group: AreaGroup | null;
  /** Roles that open the area, from the role matrix of 003 section 6.1. The API checks again. */
  roles: readonly OperatorRole[];
};

const everyone: readonly OperatorRole[] = ['super admin', 'catalog editor', 'support', 'affiliate finance'];

/**
 * Backoffice areas with a real screen. An area joins this list with its screen, its API, and
 * its end-to-end test; there are no placeholder entries (decision 0020, decision 0060).
 */
export const areas: readonly Area[] = [
  {
    href: '/painel', label: 'Painel', labelEn: 'Dashboard', icon: <Gauge />, group: null, roles: everyone,
  },
  {
    href: '/contas', label: 'Contas', labelEn: 'Accounts', icon: <Users />, group: 'Clientes', roles: ['super admin', 'support'],
  },
  {
    href: '/exclusoes', label: 'Exclusões', labelEn: 'Deletions', icon: <Trash2 />, group: 'Clientes', roles: ['super admin', 'support'],
  },
  {
    href: '/feedback', label: 'Feedback', labelEn: 'Feedback', icon: <MessageSquare />, group: 'Clientes', roles: ['super admin', 'support'],
  },
  {
    href: '/profissionais', label: 'Profissionais', labelEn: 'Professionals', icon: <Stethoscope />, group: 'Clientes', roles: ['super admin', 'support'],
  },
  {
    href: '/afiliados', label: 'Afiliados', labelEn: 'Affiliates', icon: <HandCoins />, group: 'Clientes', roles: ['super admin', 'affiliate finance'],
  },
  {
    href: '/nutricao', label: 'Painel', labelEn: 'Dashboard', icon: <Gauge />, group: 'Nutrição', roles: ['super admin', 'catalog editor'],
  },
  {
    href: '/nutricao/alimentos', label: 'Alimentos', labelEn: 'Foods', icon: <Apple />, group: 'Nutrição', roles: ['super admin', 'catalog editor'],
  },
  {
    href: '/receitas', label: 'Receitas', labelEn: 'Recipes', icon: <ChefHat />, group: 'Nutrição', roles: ['super admin', 'catalog editor'],
  },
  {
    href: '/farmacologia', label: 'Painel', labelEn: 'Dashboard', icon: <Gauge />, group: 'Farmacologia', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/farmacologia/peptideos', label: 'Peptídeos', labelEn: 'Peptides', icon: <FlaskConical />, group: 'Farmacologia', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/farmacologia/esteroides', label: 'Esteroides', labelEn: 'Steroids', icon: <Pill />, group: 'Farmacologia', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/farmacologia/sarms', label: 'SARMs', labelEn: 'SARMs', icon: <Pill />, group: 'Farmacologia', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/farmacologia/suplementos', label: 'Suplementos', labelEn: 'Supplements', icon: <Leaf />, group: 'Farmacologia', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/farmacologia/blends', label: 'Blends', labelEn: 'Blends', icon: <Layers />, group: 'Farmacologia', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/medicina-esportiva', label: 'Painel', labelEn: 'Dashboard', icon: <Gauge />, group: 'Medicina esportiva', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/medicina-esportiva/exercicios', label: 'Exercícios', labelEn: 'Exercises', icon: <Dumbbell />, group: 'Medicina esportiva', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/medicina-esportiva/programas', label: 'Programas', labelEn: 'Programs', icon: <ClipboardList />, group: 'Medicina esportiva', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/controle-de-danos', label: 'Painel', labelEn: 'Dashboard', icon: <Gauge />, group: 'Controle de danos', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/controle-de-danos/farmacos', label: 'Fármacos', labelEn: 'Drugs', icon: <Syringe />, group: 'Controle de danos', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/controle-de-danos/contextos', label: 'Contextos', labelEn: 'Contexts', icon: <Package />, group: 'Controle de danos', roles: ['super admin', 'catalog editor'],
  },
  {
    href: '/categorias', label: 'Categorias', labelEn: 'Categories', icon: <Tags />, group: 'Publicação', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/glossario', label: 'Glossário', labelEn: 'Glossary', icon: <BookOpen />, group: 'Publicação', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/artigos', label: 'Artigos', labelEn: 'Articles', icon: <FileText />, group: 'Publicação', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/noticias', label: 'Notícias', labelEn: 'News', icon: <Newspaper />, group: 'Publicação', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/termos', label: 'Termos', labelEn: 'Terms', icon: <Scale />, group: 'Publicação', roles: ['super admin'],
  },
  {
    href: '/auditoria', label: 'Auditoria', labelEn: 'Audit', icon: <ScrollText />, group: 'Operação', roles: everyone,
  },
  {
    href: '/rotinas', label: 'Rotinas', labelEn: 'Scheduled jobs', icon: <CalendarClock />, group: 'Operação', roles: ['super admin'],
  },
  {
    href: '/cambio', label: 'Câmbio', labelEn: 'Exchange rate', icon: <Coins />, group: 'Operação', roles: ['super admin'],
  },
  {
    href: '/site', label: 'Site', labelEn: 'Site', icon: <Globe />, group: 'Operação', roles: ['super admin', 'catalog editor'],
  },
  {
    href: '/operadores', label: 'Operadores', labelEn: 'Operators', icon: <UserCog />, group: 'Operação', roles: ['super admin'],
  },
];

export function allowed(roles: readonly string[], area: Pick<Area, 'roles'>): boolean {
  return area.roles.some((role) => roles.includes(role));
}

const catalogReaders: Area = {
  href: '/catalogo',
  label: 'Catálogo',
  labelEn: 'Catalog',
  icon: <FlaskConical />,
  group: 'Farmacologia',
  roles: ['super admin', 'catalog editor', 'support'],
};

/** The area that owns a path, or null for a path outside every area. */
export function areaOf(pathname: string): Area | null {
  const listed = [...areas]
    .sort((left, right) => right.href.length - left.href.length)
    .find((area) => pathname === area.href || pathname.startsWith(`${area.href}/`));
  if (listed) {
    return listed;
  }
  if (pathname === '/catalogo' || pathname.startsWith('/catalogo/')) {
    return catalogReaders;
  }
  return null;
}

const groupsEn: Record<AreaGroup, string> = {
  Clientes: 'Customers',
  Nutrição: 'Nutrition',
  Farmacologia: 'Pharmacology',
  'Medicina esportiva': 'Sports medicine',
  'Controle de danos': 'Harm control',
  Publicação: 'Publishing',
  Operação: 'Operations',
};

/** The label of an area in the interface language. */
export function areaLabel(area: Pick<Area, 'label' | 'labelEn'>, language: OfficeLanguage): string {
  return language === 'en' ? area.labelEn : area.label;
}

/** The group title of an area in the interface language. */
export function areaGroup(area: Pick<Area, 'group'>, language: OfficeLanguage): string | null {
  if (!area.group) return null;
  return language === 'en' ? groupsEn[area.group] : area.group;
}

/** The menu for one operator: only the areas the operator's roles open, grouped. */
export function menuFor(roles: readonly string[], language: OfficeLanguage = 'pt'): OperatorNavGroup[] {
  return areas.filter((item) => allowed(roles, item)).reduce<OperatorNavGroup[]>((groups, area) => {
    let title: string | undefined;
    if (area.group) {
      title = language === 'en' ? groupsEn[area.group] : area.group;
    }
    const item = { href: area.href, label: areaLabel(area, language), icon: area.icon };
    const group = groups.find((entry) => entry.title === title);
    if (group) {
      group.items.push(item);
      return groups;
    }
    return [...groups, title ? { title, items: [item] } : { items: [item] }];
  }, []);
}

export const roleLabelsEn: Record<string, string> = {
  'super admin': 'Super admin',
  'catalog editor': 'Catalog editor',
  support: 'Support',
  'affiliate finance': 'Affiliate finance',
};

export const roleLabels: Record<string, string> = {
  'super admin': 'Super admin',
  'catalog editor': 'Editor de catálogo',
  support: 'Suporte',
  'affiliate finance': 'Financeiro de afiliados',
};
