import type { CustomerContext } from './inventory-ports';
import type { Clock, IdSource } from './ports';

/** Ports and rules of the Progresso module (012/FR-010..FR-013, 001/FR-023). */

export const photoAngles = ['front', 'side', 'back'] as const;
export type PhotoAngle = (typeof photoAngles)[number];

export const maxFileBytes = 5 * 1024 * 1024;

export const photoContentTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type WeightRow = {
  day: string;
  weightKg: number;
  note: string | null;
};

export type PhotoRow = {
  id: string;
  angle: PhotoAngle;
  note: string | null;
  fileId: string;
  createdAt: Date;
};

export type FileInput = {
  contentType: string;
  bytes: Buffer;
};

export interface ProgressStore {
  /** The member exists in the group and is active. */
  memberExists(groupId: string, memberId: string): Promise<boolean>;
  weights(groupId: string, memberId: string): Promise<WeightRow[]>;
  upsertWeight(
    groupId: string,
    memberId: string,
    day: string,
    weightKg: number,
    note: string | null,
    at: Date,
  ): Promise<void>;
  /** Deletes the record; its photos and their files go too. False when nothing existed. */
  deleteWeight(groupId: string, memberId: string, day: string): Promise<boolean>;
  photos(
    groupId: string,
    memberId: string,
    days: string[],
  ): Promise<(PhotoRow & { day: string })[]>;
  /** Replaces the photo of the member, day, and angle; the replaced file id comes back. */
  upsertPhoto(
    groupId: string,
    row: PhotoRow & { memberId: string; day: string },
  ): Promise<string | null>;
  /** Removes the photo; its file id comes back. */
  /** Deletes the photo; when onlyMember is set, the row must belong to that member, so a
   * linked member cannot remove another member's photo by guessing the id (012/NFR-002). */
  deletePhoto(groupId: string, photoId: string, onlyMember?: string): Promise<string | null>;
}

export interface ProgressFileStore {
  saveFile(
    groupId: string,
    file: { id: string; kind: 'progress_photo'; contentType: string; bytes: Buffer },
  ): Promise<void>;
  deleteFiles(groupId: string, ids: string[]): Promise<void>;
}

/** Issues the short-lived download grant of a file (decision 0025). */
export interface FileGrants {
  issue(groupId: string, fileId: string): string;
}

export type ProgressResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'not_found' }
  | { status: 'refused'; code: 'weight_missing' | 'file_too_large' | 'file_type' };

export type RecordView = {
  day: string;
  weightKg: number;
  note: string | null;
  photos: { id: string; angle: PhotoAngle; note: string | null; url: string; createdAt: Date }[];
};

/**
 * Weight records and progress photos (012/FR-010..FR-013). The owner manages any member of the
 * group; a linked member manages only their own records (decision 0011). A photo never changes
 * the saved weight.
 */
export default class ProgressBook {
  readonly #store: ProgressStore;

  readonly #files: ProgressFileStore;

  readonly #grants: FileGrants;

  readonly #ids: IdSource;

  readonly #clock: Clock;

  constructor(
    store: ProgressStore,
    files: ProgressFileStore,
    grants: FileGrants,
    ids: IdSource,
    clock: Clock,
  ) {
    this.#store = store;
    this.#files = files;
    this.#grants = grants;
    this.#ids = ids;
    this.#clock = clock;
  }

  async list(
    customer: CustomerContext,
    requestedMember?: string,
  ): Promise<ProgressResult<{ memberId: string; records: RecordView[] }>> {
    const memberId = await this.#member(customer, requestedMember);
    if (!memberId) {
      return { status: 'not_found' };
    }
    const weights = await this.#store.weights(customer.groupId, memberId);
    const photos = await this.#store.photos(
      customer.groupId,
      memberId,
      weights.map((row) => row.day),
    );
    const records = weights.map((row) => this.#view(customer, row, photos));
    return { status: 'ok', value: { memberId, records } };
  }

  /** One day of one member, with its photos; the answer of a save (012/AC-010.1). */
  async record(
    customer: CustomerContext,
    memberId: string,
    day: string,
  ): Promise<ProgressResult<RecordView>> {
    const scoped = await this.#member(customer, memberId);
    if (!scoped) {
      return { status: 'not_found' };
    }
    const weights = await this.#store.weights(customer.groupId, scoped);
    const row = weights.find((weight) => weight.day === day);
    if (!row) {
      return { status: 'not_found' };
    }
    const photos = await this.#store.photos(customer.groupId, scoped, [day]);
    return { status: 'ok', value: this.#view(customer, row, photos) };
  }

  /** One record per member and day; saving again replaces weight and note (012/AC-010.1). */
  async save(
    customer: CustomerContext,
    day: string,
    input: { memberId: string; weightKg: number; note?: string | null | undefined },
  ): Promise<ProgressResult<{ memberId: string; day: string }>> {
    const memberId = await this.#member(customer, input.memberId);
    if (!memberId) {
      return { status: 'not_found' };
    }
    await this.#store.upsertWeight(
      customer.groupId,
      memberId,
      day,
      input.weightKg,
      input.note?.trim() || null,
      this.#clock.now(),
    );
    return { status: 'ok', value: { memberId, day } };
  }

  /** Deleting removes the record, its photos, and their files (012/AC-010.2). */
  async remove(
    customer: CustomerContext,
    day: string,
    memberId: string,
  ): Promise<ProgressResult<null>> {
    const scoped = await this.#member(customer, memberId);
    if (!scoped) {
      return { status: 'not_found' };
    }
    const photos = await this.#store.photos(customer.groupId, scoped, [day]);
    const removed = await this.#store.deleteWeight(customer.groupId, scoped, day);
    if (!removed) {
      return { status: 'not_found' };
    }
    await this.#files.deleteFiles(customer.groupId, photos.map((photo) => photo.fileId));
    return { status: 'ok', value: null };
  }

  /** Attaches a photo to an existing record (012/AC-011.1); the weight never changes. */
  async addPhoto(
    customer: CustomerContext,
    day: string,
    input: {
      memberId: string;
      angle: PhotoAngle;
      note?: string | null | undefined;
      file: { contentType: string; dataBase64: string };
    },
  ): Promise<ProgressResult<{ memberId: string; day: string }>> {
    const memberId = await this.#member(customer, input.memberId);
    if (!memberId) {
      return { status: 'not_found' };
    }
    const checked = ProgressBook.#file(input.file, photoContentTypes);
    if (checked.status !== 'ok') {
      return checked;
    }
    const records = await this.#store.weights(customer.groupId, memberId);
    if (!records.some((row) => row.day === day)) {
      return { status: 'refused', code: 'weight_missing' };
    }
    const fileId = this.#ids.next();
    await this.#files.saveFile(customer.groupId, {
      id: fileId,
      kind: 'progress_photo',
      contentType: input.file.contentType,
      bytes: checked.value,
    });
    const replaced = await this.#store.upsertPhoto(customer.groupId, {
      id: this.#ids.next(),
      memberId,
      day,
      angle: input.angle,
      note: input.note?.trim() || null,
      fileId,
      createdAt: this.#clock.now(),
    });
    if (replaced) {
      await this.#files.deleteFiles(customer.groupId, [replaced]);
    }
    return { status: 'ok', value: { memberId, day } };
  }

  async removePhoto(customer: CustomerContext, photoId: string): Promise<ProgressResult<null>> {
    const onlyMember = customer.role === 'owner' ? undefined : customer.memberId;
    const fileId = await this.#store.deletePhoto(customer.groupId, photoId, onlyMember);
    if (!fileId) {
      return { status: 'not_found' };
    }
    await this.#files.deleteFiles(customer.groupId, [fileId]);
    return { status: 'ok', value: null };
  }

  #view(
    customer: CustomerContext,
    row: WeightRow,
    photos: (PhotoRow & { day: string })[],
  ): RecordView {
    return {
      ...row,
      photos: photos
        .filter((photo) => photo.day === row.day)
        .map((photo) => ({
          id: photo.id,
          angle: photo.angle,
          note: photo.note,
          url: ProgressBook.#url(photo.fileId, this.#grants.issue(customer.groupId, photo.fileId)),
          createdAt: photo.createdAt,
        })),
    };
  }

  /** The member the caller may touch: anything for the owner, only their own otherwise. */
  async #member(customer: CustomerContext, requested?: string): Promise<string | null> {
    const memberId = customer.role === 'owner' && requested ? requested : customer.memberId;
    return await this.#store.memberExists(customer.groupId, memberId) ? memberId : null;
  }

  static #file(
    input: { contentType: string; dataBase64: string },
    types: readonly string[],
  ): ProgressResult<Buffer> {
    if (!types.includes(input.contentType)) {
      return { status: 'refused', code: 'file_type' };
    }
    const bytes = Buffer.from(input.dataBase64, 'base64');
    if (bytes.length === 0 || bytes.length > maxFileBytes) {
      return { status: 'refused', code: 'file_too_large' };
    }
    return { status: 'ok', value: bytes };
  }

  static #url(fileId: string, grant: string): string {
    return `/v1/app/files/${fileId}?grant=${encodeURIComponent(grant)}`;
  }
}
