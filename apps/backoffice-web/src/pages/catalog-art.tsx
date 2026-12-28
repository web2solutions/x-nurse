/** Decorative marks for the two catalogs. The caption beside them carries the meaning. */
export function ProductCatalogArt() {
  return (
    <svg viewBox="0 0 168 72" className="h-16 w-40 shrink-0 text-primary" aria-hidden>
      <rect x="4" y="10" width="46" height="52" rx="8" className="fill-primary/15 stroke-primary" strokeWidth="1.5" />
      <rect x="14" y="20" width="26" height="6" rx="3" className="fill-primary/70" />
      <rect x="14" y="32" width="18" height="4" rx="2" className="fill-primary/40" />
      <rect x="14" y="42" width="22" height="4" rx="2" className="fill-primary/40" />
      <rect x="60" y="10" width="46" height="52" rx="8" className="fill-accent/15 stroke-accent" strokeWidth="1.5" />
      <circle cx="83" cy="30" r="8" className="fill-accent/70" />
      <rect x="70" y="44" width="26" height="4" rx="2" className="fill-accent/40" />
      <rect x="116" y="10" width="46" height="52" rx="8" className="fill-primary/10 stroke-border" strokeWidth="1.5" />
      <rect x="128" y="22" width="22" height="28" rx="4" className="fill-primary/30" />
    </svg>
  );
}

/** Nutrition dashboard: a plate, a serving, and the diary numbers. */
export function NutritionDashboardArt() {
  return (
    <svg viewBox="0 0 220 88" className="h-20 w-52 shrink-0 text-primary" aria-hidden>
      <ellipse cx="58" cy="48" rx="42" ry="22" className="fill-primary/15 stroke-primary" strokeWidth="1.5" />
      <ellipse cx="58" cy="44" rx="24" ry="12" className="fill-primary/35" />
      <rect x="118" y="18" width="84" height="10" rx="5" className="fill-primary/55" />
      <rect x="118" y="38" width="64" height="8" rx="4" className="fill-primary/30" />
      <rect x="118" y="56" width="74" height="8" rx="4" className="fill-primary/30" />
    </svg>
  );
}

/** Pharmacology dashboard: a sealed vial, a mixed vial, and a cycle mark. */
export function PharmacologyDashboardArt() {
  return (
    <svg viewBox="0 0 220 88" className="h-20 w-52 shrink-0 text-primary" aria-hidden>
      <rect x="16" y="18" width="36" height="54" rx="8" className="fill-primary/15 stroke-primary" strokeWidth="1.5" />
      <rect x="24" y="10" width="20" height="12" rx="3" className="fill-primary/50" />
      <rect x="24" y="40" width="20" height="22" rx="3" className="fill-primary/35" />
      <rect x="72" y="18" width="36" height="54" rx="8" className="fill-accent/15 stroke-accent" strokeWidth="1.5" />
      <rect x="80" y="10" width="20" height="12" rx="3" className="fill-accent/50" />
      <rect x="80" y="34" width="20" height="28" rx="3" className="fill-accent/40" />
      <circle cx="156" cy="44" r="22" className="fill-primary/10 stroke-primary" strokeWidth="1.5" />
      <path d="M156 28v16l12 8" className="stroke-primary" strokeWidth="2" fill="none" />
    </svg>
  );
}

/** Sports dashboard: a bar, plates, and a program day. */
export function SportsDashboardArt() {
  return (
    <svg viewBox="0 0 220 88" className="h-20 w-52 shrink-0 text-primary" aria-hidden>
      <rect x="18" y="40" width="120" height="8" rx="4" className="fill-primary/55" />
      <rect x="28" y="24" width="12" height="40" rx="3" className="fill-primary/35 stroke-primary" strokeWidth="1.5" />
      <rect x="116" y="24" width="12" height="40" rx="3" className="fill-primary/35 stroke-primary" strokeWidth="1.5" />
      <rect x="156" y="18" width="48" height="52" rx="8" className="fill-accent/15 stroke-accent" strokeWidth="1.5" />
      <rect x="166" y="30" width="28" height="6" rx="3" className="fill-accent/50" />
      <rect x="166" y="44" width="20" height="6" rx="3" className="fill-accent/30" />
    </svg>
  );
}

/** Harm-control dashboard: a body outline and signal marks. The drawing is not a diagnosis. */
export function HarmDashboardArt() {
  return (
    <svg viewBox="0 0 220 88" className="h-20 w-52 shrink-0 text-primary" aria-hidden>
      <circle cx="70" cy="18" r="10" className="fill-primary/20 stroke-primary" strokeWidth="1.5" />
      <path d="M70 30v28M52 42h36M58 72l12-14 12 14" className="stroke-primary" strokeWidth="2" fill="none" />
      <circle cx="132" cy="28" r="6" className="fill-accent/70" />
      <circle cx="156" cy="48" r="6" className="fill-primary/70" />
      <circle cx="132" cy="66" r="6" className="fill-accent/40" />
      <rect x="176" y="24" width="28" height="40" rx="6" className="fill-primary/10 stroke-border" strokeWidth="1.5" />
    </svg>
  );
}

/** A diary food is a name, a serving, and nutrients. The drawing does not identify a species. */
export function FoodCatalogArt() {
  return (
    <svg viewBox="0 0 168 72" className="h-8 w-20 shrink-0 text-primary" aria-hidden>
      <ellipse cx="52" cy="40" rx="36" ry="18" className="fill-primary/15 stroke-primary" strokeWidth="1.5" />
      <ellipse cx="52" cy="36" rx="22" ry="10" className="fill-primary/35" />
      <rect x="100" y="16" width="56" height="8" rx="4" className="fill-primary/50" />
      <rect x="100" y="32" width="40" height="6" rx="3" className="fill-primary/30" />
      <rect x="100" y="46" width="48" height="6" rx="3" className="fill-primary/30" />
    </svg>
  );
}
