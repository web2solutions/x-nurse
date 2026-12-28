import type { ReactNode } from 'react';
import {
  Apple, BookOpen, CalendarClock, ChefHat, Coins, Dumbbell, FileText, Gauge, Globe, HandCoins,
  MessageSquare, Newspaper, Package, Scale, ScrollText, Stethoscope, Tags, Trash2, UserCog, Users,
} from 'lucide-react';
import type { OperatorNavGroup } from '@x-nurse/ui';
import type { OfficeLanguage } from './language';

export type OperatorRole = 'super admin' | 'catalog editor' | 'support' | 'affiliate finance';

type Area = {
  href: string;
  label: string;
  /** The English label (003/FR-023). */
  labelEn: string;
  icon: ReactNode;
  group: 'Clientes' | 'Conteúdo' | 'Operação' | null;
  /** Roles that open the area, from the role matrix of 003 section 6.1. The API checks again. */
  roles: readonly OperatorRole[];
};

const everyone: readonly OperatorRole[] = ['super admin', 'catalog editor', 'support', 'affiliate finance'];

/**
 * Backoffice areas with a real screen. An area joins this list with its screen, its API, and
 * its end-to-end test; there are no placeholder entries (decision 0020).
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
    href: '/catalogo', label: 'Catálogo', labelEn: 'Catalog', icon: <Package />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/controle-de-danos', label: 'Controle de danos', labelEn: 'Harm control', icon: <Package />, group: 'Conteúdo', roles: ['super admin', 'catalog editor'],
  },
  {
    href: '/treinos', label: 'Treinos', labelEn: 'Training', icon: <Dumbbell />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/alimentos', label: 'Alimentos', labelEn: 'Foods', icon: <Apple />, group: 'Conteúdo', roles: ['super admin', 'catalog editor'],
  },
  {
    href: '/receitas', label: 'Receitas', labelEn: 'Recipes', icon: <ChefHat />, group: 'Conteúdo', roles: ['super admin', 'catalog editor'],
  },
  {
    href: '/categorias', label: 'Categorias', labelEn: 'Categories', icon: <Tags />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/glossario', label: 'Glossário', labelEn: 'Glossary', icon: <BookOpen />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/artigos', label: 'Artigos', labelEn: 'Articles', icon: <FileText />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/noticias', label: 'Notícias', labelEn: 'News', icon: <Newspaper />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/termos', label: 'Termos', labelEn: 'Terms', icon: <Scale />, group: 'Conteúdo', roles: ['super admin'],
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

/** The area that owns a path, or null for a path outside every area. */
export function areaOf(pathname: string): Area | null {
  return areas.find((area) => pathname === area.href || pathname.startsWith(`${area.href}/`)) ?? null;
}

const groupsEn: Record<NonNullable<Area['group']>, string> = {
  Clientes: 'Customers', Conteúdo: 'Content', Operação: 'Operations',
};

/** The label of an area in the interface language. */
export function areaLabel(area: Pick<Area, 'label' | 'labelEn'>, language: OfficeLanguage): string {
  return language === 'en' ? area.labelEn : area.label;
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
