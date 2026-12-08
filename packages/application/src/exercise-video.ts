export type VideoRecord = {
  contentType: 'video/mp4' | 'video/webm';
  byteLength: number;
  sha256: string;
  body: Uint8Array;
};

export type VideoState =
  | { available: false; reason: 'no-rights-cleared-file' }
  | { available: true; contentType: VideoRecord['contentType']; byteLength: number };

export interface VideoStore {
  find(exerciseId: string): Promise<VideoRecord | null>;
  save(exerciseId: string, video: VideoRecord): Promise<void>;
}

/** The video record lives on the server (XNU-128). No file is invented. */
export default class ExerciseVideo {
  readonly #store: VideoStore;

  readonly #digest: (body: Uint8Array) => string;

  constructor(store: VideoStore, digest: (body: Uint8Array) => string) {
    this.#store = store;
    this.#digest = digest;
  }

  async read(exerciseId: string): Promise<VideoState> {
    const found = await this.#store.find(exerciseId);
    if (found === null) {
      return { available: false, reason: 'no-rights-cleared-file' };
    }
    return {
      available: true,
      contentType: found.contentType,
      byteLength: found.byteLength,
    };
  }

  async store(
    exerciseId: string,
    video: VideoRecord,
  ): Promise<{ status: 'ok' } | { status: 'refused'; reason: 'empty' | 'type' | 'hash' }> {
    if (video.body.byteLength === 0 || video.byteLength !== video.body.byteLength) {
      return { status: 'refused', reason: 'empty' };
    }
    if (video.contentType !== 'video/mp4' && video.contentType !== 'video/webm') {
      return { status: 'refused', reason: 'type' };
    }
    const digest = this.#digest(video.body);
    if (!/^[0-9a-f]{64}$/u.test(video.sha256) || digest !== video.sha256) {
      return { status: 'refused', reason: 'hash' };
    }
    await this.#store.save(exerciseId, video);
    return { status: 'ok' };
  }
}
