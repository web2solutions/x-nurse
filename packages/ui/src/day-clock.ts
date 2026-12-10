export type Moment = { label: string; hour: number };
export type FoodNote = 'jejum' | 'com refeição' | 'longe da comida';

const moments: [RegExp, string, number][] = [
  [/jejum|fasting|ao acordar|manh[aã]|morning/iu, 'Manhã', 7],
  [/almo[cç]o|meio-dia|lunch|midday/iu, 'Meio-dia', 12],
  [/tarde|afternoon|pr[eé]-treino|pre-workout|treino|workout/iu, 'Tarde', 16],
  [/noite|evening|jantar|dinner/iu, 'Noite', 20],
  [/dormir|deitar|sono|bedtime|sleep/iu, 'Antes de dormir', 22.5],
];

const food: [RegExp, FoodNote][] = [
  [/jejum|est[oô]mago vazio|fasting|empty stomach/iu, 'jejum'],
  [/longe (?:da comida|das refei[cç][oõ]es)|away from (?:food|meals)/iu, 'longe da comida'],
  [/com (?:a )?refei[cç][aã]o|com comida|with food|with a meal/iu, 'com refeição'],
];

/** A 24-hour dial: midnight at the top, hours run clockwise. */
export default class DayClock {
  /** Moments of the day the published text names, in clock order. */
  static moments(text: string): Moment[] {
    return moments.filter(([pattern]) => pattern.test(text))
      .map(([, label, hour]) => ({ label, hour }));
  }

  /** The text allows any hour of the day. */
  static anytime(text: string): boolean {
    return /qualquer (?:hora|hor[aá]rio)|any time|anytime/iu.test(text);
  }

  static food(text: string): FoodNote[] {
    return food.filter(([pattern]) => pattern.test(text)).map(([, note]) => note);
  }

  static point(hour: number, radius: number, center = 100): { x: number; y: number } {
    const angle = ((hour % 24) / 24) * 2 * Math.PI;
    return {
      x: Math.round((center + radius * Math.sin(angle)) * 100) / 100,
      y: Math.round((center - radius * Math.cos(angle)) * 100) / 100,
    };
  }

  /** Clockwise arc from one hour to another; wraps past midnight. */
  static arc(from: number, to: number, radius: number, center = 100): string {
    const span = (((to - from) % 24) + 24) % 24;
    const start = DayClock.point(from, radius, center);
    const end = DayClock.point(from + span, radius, center);
    const large = span > 12 ? 1 : 0;
    return `M${start.x} ${start.y}A${radius} ${radius} 0 ${large} 1 ${end.x} ${end.y}`;
  }

  /** Evenly spaced doses from the first hour; a model of the interval, not a schedule. */
  static doses(perDay: number, first = 8): number[] {
    const count = Math.max(0, Math.min(6, Math.floor(perDay)));
    return Array.from({ length: count }, (_, index) => (first + (index * 24) / count) % 24);
  }

  static label(hour: number): string {
    const whole = Math.floor(hour);
    const minutes = Math.round((hour - whole) * 60);
    return `${String(whole).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }
}
