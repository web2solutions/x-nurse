export const appRoutes = [
  '/sign-in',
  '/confirm-email',
  '/home',
  '/profile',
  '/group',
  '/members',
  '/catalog',
  '/inventory',
  '/protocol',
  '/schedule',
  '/progress',
  '/simulator',
  '/feed',
  '/proposal',
  '/calculator',
  '/compare',
  '/orders',
  '/news',
  '/affiliate',
  '/lab',
  '/account',
  '/public',
] as const;

export type AppRoute = (typeof appRoutes)[number];

const paymentPattern = /checkout|payment|billing|stripe|subscribe/u;

export function paymentRoutes(routes: readonly string[]): string[] {
  return routes.filter((route) => paymentPattern.test(route));
}

export function screenFor(path: string): AppRoute {
  const match = appRoutes.find((route) => route === path);
  return match ?? '/sign-in';
}
