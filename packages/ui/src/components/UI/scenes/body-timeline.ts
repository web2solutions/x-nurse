import type { BodyFeature, BodyRegion, PublicBodyTimeline } from '@x-nurse/contracts';

export type BodySceneChannel = {
  id: string; feature: BodyFeature; mode: 'appearance' | 'mechanism';
  region: BodyRegion; amount: number;
};
export type BodySceneState = { compound: string; channels: BodySceneChannel[]; focus?: string };

/** Authored illustration transport. Its index is a presentation step, never a clinical clock. */
export class BodyTimelinePlayback {
  constructor(
    readonly compound: string,
    private readonly document: PublicBodyTimeline | null,
  ) {}

  get channels(): PublicBodyTimeline['channels'] {
    return this.document?.compoundSlug === this.compound ? this.document.channels : [];
  }

  channel(id: string) {
    return this.channels.find((item) => item.id === id) ?? null;
  }

  station(id: string, position: number) {
    const item = this.channel(id);
    if (!item) return null;
    return item.frames[Math.round(BodyTimelinePlayback.position(position, item.frames.length))] ?? null;
  }

  resolve(positions: Readonly<Record<string, number>>): BodySceneState {
    return {
      compound: this.compound,
      channels: this.channels.flatMap((item) => {
        if (!Object.hasOwn(positions, item.id)) return [];
        const position = BodyTimelinePlayback.position(positions[item.id] ?? 0, item.frames.length);
        const first = item.frames[Math.floor(position)];
        const next = item.frames[Math.min(Math.floor(position) + 1, item.frames.length - 1)];
        if (!first || !next) return [];
        const fraction = position - Math.floor(position);
        const eased = fraction * fraction * (3 - 2 * fraction);
        return [{ id: item.id, feature: item.feature, region: item.region, mode: item.mode,
          amount: first.value + (next.value - first.value) * eased }];
      }),
    };
  }

  private static position(value: number, length: number) {
    return Number.isFinite(value) ? Math.max(0, Math.min(length - 1, value)) : 0;
  }
}
