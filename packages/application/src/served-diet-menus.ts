import { DietDayEnergy } from '@x-nurse/domain';

type StoredMenu = {
  readonly dayKind: string;
  readonly recipe: { readonly calories: number | null };
};

interface DietMenuReader<Menu extends StoredMenu> {
  menus(memberId: string, diet: string): Promise<Menu[]>;
}

/** The menus of a diet that a member may see: only the days that are a full day (029/FR-042). */
export default class ServedDietMenus<Menu extends StoredMenu> {
  readonly #reader: DietMenuReader<Menu>;

  constructor(reader: DietMenuReader<Menu>) {
    this.#reader = reader;
  }

  async of(memberId: string, diet: string): Promise<Menu[]> {
    const stored = await this.#reader.menus(memberId, diet);
    const served = new Set([...new Set(stored.map((menu) => menu.dayKind))].filter((dayKind) => (
      new DietDayEnergy(
        stored.filter((menu) => menu.dayKind === dayKind).map((menu) => menu.recipe.calories),
      ).isFullDay()
    )));
    return stored.filter((menu) => served.has(menu.dayKind));
  }
}
