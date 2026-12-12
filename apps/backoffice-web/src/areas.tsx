import type { ReactNode } from 'react';
import {
  Apple, BookOpen, CalendarClock, Coins, Dumbbell, FileText, Gauge, HandCoins, MessageSquare,
  Newspaper, Package, Scale, ScrollText, Tags, Trash2, UserCog, Users,
} from 'lucide-react';
import type { OperatorNavGroup } from '@x-nurse/ui';

export type OperatorRole = 'super admin' | 'catalog editor' | 'support' | 'affiliate finance';

type Area = {
  href: string;
  label: string;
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
    href: '/painel', label: 'Painel', icon: <Gauge />, group: null, roles: everyone,
  },
  {
    href: '/contas', label: 'Contas', icon: <Users />, group: 'Clientes', roles: ['super admin', 'support'],
  },
  {
    href: '/exclusoes', label: 'Exclusões', icon: <Trash2 />, group: 'Clientes', roles: ['super admin', 'support'],
  },
  {
    href: '/feedback', label: 'Feedback', icon: <MessageSquare />, group: 'Clientes', roles: ['super admin', 'support'],
  },
  {
    href: '/afiliados', label: 'Afiliados', icon: <HandCoins />, group: 'Clientes', roles: ['super admin', 'affiliate finance'],
  },
  {
    href: '/catalogo', label: 'Catálogo', icon: <Package />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/treinos', label: 'Treinos', icon: <Dumbbell />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/alimentos', label: 'Alimentos', icon: <Apple />, group: 'Conteúdo', roles: ['super admin', 'catalog editor'],
  },
  {
    href: '/categorias', label: 'Categorias', icon: <Tags />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/glossario', label: 'Glossário', icon: <BookOpen />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/artigos', label: 'Artigos', icon: <FileText />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/noticias', label: 'Notícias', icon: <Newspaper />, group: 'Conteúdo', roles: ['super admin', 'catalog editor', 'support'],
  },
  {
    href: '/termos', label: 'Termos', icon: <Scale />, group: 'Conteúdo', roles: ['super admin'],
  },
  {
    href: '/auditoria', label: 'Auditoria', icon: <ScrollText />, group: 'Operação', roles: everyone,
  },
  {
    href: '/rotinas', label: 'Rotinas', icon: <CalendarClock />, group: 'Operação', roles: ['super admin'],
  },
  {
    href: '/cambio', label: 'Câmbio', icon: <Coins />, group: 'Operação', roles: ['super admin'],
  },
  {
    href: '/operadores', label: 'Operadores', icon: <UserCog />, group: 'Operação', roles: ['super admin'],
  },
];

export function allowed(roles: readonly string[], area: Pick<Area, 'roles'>): boolean {
  return area.roles.some((role) => roles.includes(role));
}

/** The area that owns a path, or null for a path outside every area. */
export function areaOf(pathname: string): Area | null {
  return areas.find((area) => pathname === area.href || pathname.startsWith(`${area.href}/`)) ?? null;
}

/** The menu for one operator: only the areas the operator's roles open, grouped. */
export function menuFor(roles: readonly string[]): OperatorNavGroup[] {
  return areas.filter((item) => allowed(roles, item)).reduce<OperatorNavGroup[]>((groups, area) => {
    const title = area.group ?? undefined;
    const item = { href: area.href, label: area.label, icon: area.icon };
    const group = groups.find((entry) => entry.title === title);
    if (group) {
      group.items.push(item);
      return groups;
    }
    return [...groups, title ? { title, items: [item] } : { items: [item] }];
  }, []);
}

export const roleLabels: Record<string, string> = {
  'super admin': 'Super admin',
  'catalog editor': 'Editor de catálogo',
  support: 'Suporte',
  'affiliate finance': 'Financeiro de afiliados',
};
