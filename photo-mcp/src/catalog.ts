/**
 * Local catalog of the photos: one SQLite row per image file, with what the
 * scan measured (EXIF, hashes, sharpness), the sorting decisions, the
 * metadata written for the site and the export and upload state.
 *
 * The originals are never modified: the catalog only records their path.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { API_MIN_HEIGHT, API_MIN_WIDTH } from './config.js';

/** Sorting decision taken on a photo. */
export type PhotoStatus = 'new' | 'selected' | 'rejected';

/** Statuses a photo can be given by hand. */
export const PHOTO_STATUSES = ['new', 'selected', 'rejected'] as const satisfies readonly PhotoStatus[];

/**
 * Where a photo stands in the workflow, derived from its status and from
 * what was done to it: new, selected, described, exported then uploaded, or
 * rejected at any point.
 */
export type PhotoStage = 'new' | 'selected' | 'rejected' | 'described' | 'exported' | 'uploaded';

/** Stages a list can be filtered on. */
export const PHOTO_STAGES = [
  'new',
  'selected',
  'rejected',
  'described',
  'exported',
  'uploaded',
] as const satisfies readonly PhotoStage[];

/** Remarks computed from the measurements, to help sorting. */
export const PHOTO_FLAGS = [
  'duplicate',
  'similar',
  'best_of_group',
  'blurry',
  'too_small',
  'dark',
  'overexposed',
  'unreadable',
  'no_date',
] as const;

/** One of {@link PHOTO_FLAGS}. */
export type PhotoFlag = (typeof PHOTO_FLAGS)[number];

/** Average brightness (0 to 255) under which a photo is flagged as dark. */
const DARK_BRIGHTNESS = 45;

/** Share of burnt pixels above which a photo is flagged as overexposed. */
const OVEREXPOSED_SHARE = 0.15;

/** What the scan learns about a file. */
export interface ScannedFile {
  path: string;
  folder: string;
  fileName: string;
  fileSize: number;
  /** Last modification time, in milliseconds since the epoch. */
  fileMtime: number;
  sha256: string | null;
  /** Width once the EXIF orientation is applied. */
  width: number | null;
  /** Height once the EXIF orientation is applied. */
  height: number | null;
  /** Local wall-clock capture time, `YYYY-MM-DDTHH:mm:ss`. */
  takenAt: string | null;
  /** `exif` when the date comes from the camera, `file` when it is the file date. */
  dateSource: 'exif' | 'file' | null;
  camera: string | null;
  lens: string | null;
  focalLength: number | null;
  aperture: number | null;
  exposureTime: number | null;
  iso: number | null;
  latitude: number | null;
  longitude: number | null;
  /** 64-bit difference hash, as 16 hexadecimal digits. */
  dhash: string | null;
  /** Variance of the Laplacian on a 512 px copy: the higher, the sharper. */
  sharpness: number | null;
  /** Average luminance, from 0 to 255. */
  brightness: number | null;
  /** Share of pixels that are almost black. */
  clippedShadows: number | null;
  /** Share of pixels that are almost white. */
  clippedHighlights: number | null;
  /** Why the file could not be read, when it could not. */
  error: string | null;
}

/** Metadata written for the site. */
export interface PhotoMetadata {
  title: string;
  alt: string;
  description: string | null;
  /** Slug of the category on the site. */
  categorySlug: string;
  /** Slugs of the albums the photo goes into. */
  albumSlugs: string[];
  /** Whether the photo is published as visible; `null` uses the default. */
  visible: boolean | null;
}

/** A photo of the catalog. */
export interface PhotoRecord extends ScannedFile {
  id: number;
  /** Id of the photo this file is an exact copy of. */
  duplicateOf: number | null;
  /** Id of the burst group (the smallest id of its members). */
  groupId: number | null;
  /** Whether this photo is the sharpest of its group. */
  groupBest: boolean;
  status: PhotoStatus;
  title: string | null;
  alt: string | null;
  description: string | null;
  categorySlug: string | null;
  albumSlugs: string[];
  visible: boolean | null;
  describedAt: string | null;
  exportPath: string | null;
  exportWidth: number | null;
  exportHeight: number | null;
  exportSize: number | null;
  exportedAt: string | null;
  remoteId: number | null;
  remoteIri: string | null;
  uploadedAt: string | null;
  uploadError: string | null;
  scannedAt: string;
  stage: PhotoStage;
}

/** Criteria of a list of photos. All are optional and combined with AND. */
export interface PhotoFilter {
  ids?: readonly number[];
  stage?: PhotoStage;
  flag?: PhotoFlag;
  /** Folder; its subfolders are included. */
  folder?: string;
  /** First capture day, `YYYY-MM-DD`, included. */
  from?: string;
  /** Last capture day, `YYYY-MM-DD`, included. */
  to?: string;
  groupId?: number;
  /** Leaves out exact copies, the non-best shots of a burst and unreadable files. */
  bestOnly?: boolean;
  minSharpness?: number;
  sort?: 'date' | 'sharpness' | 'path';
  limit?: number;
  offset?: number;
}

/** Thresholds used to compute the flags. */
export interface FlagThresholds {
  blurThreshold: number;
}

/** Data the grouping needs about each photo. */
export interface GroupingRow {
  id: number;
  sha256: string | null;
  takenAt: string | null;
  dhash: string | null;
  sharpness: number | null;
  pixels: number;
}

/** Counts that describe the whole catalog. */
export interface CatalogSummary {
  total: number;
  totalBytes: number;
  byStage: Record<PhotoStage, number>;
  byFlag: Record<PhotoFlag, number>;
  byYear: { year: string; count: number }[];
  topFolders: { folder: string; count: number }[];
}

/** SQL expression of {@link PhotoStage}. */
const STAGE_SQL = `CASE
  WHEN status = 'rejected' THEN 'rejected'
  WHEN remote_id IS NOT NULL THEN 'uploaded'
  WHEN export_path IS NOT NULL THEN 'exported'
  WHEN described_at IS NOT NULL THEN 'described'
  WHEN status = 'selected' THEN 'selected'
  ELSE 'new' END`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS photo (
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  folder TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  file_mtime INTEGER NOT NULL,
  sha256 TEXT,
  width INTEGER,
  height INTEGER,
  taken_at TEXT,
  date_source TEXT,
  camera TEXT,
  lens TEXT,
  focal_length REAL,
  aperture REAL,
  exposure_time REAL,
  iso INTEGER,
  latitude REAL,
  longitude REAL,
  dhash TEXT,
  sharpness REAL,
  brightness REAL,
  clipped_shadows REAL,
  clipped_highlights REAL,
  error TEXT,
  duplicate_of INTEGER,
  group_id INTEGER,
  group_best INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'selected', 'rejected')),
  title TEXT,
  alt TEXT,
  description TEXT,
  category_slug TEXT,
  album_slugs TEXT,
  visible INTEGER,
  described_at TEXT,
  export_path TEXT,
  export_width INTEGER,
  export_height INTEGER,
  export_size INTEGER,
  exported_at TEXT,
  remote_id INTEGER,
  remote_iri TEXT,
  uploaded_at TEXT,
  upload_error TEXT,
  scanned_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_photo_taken_at ON photo (taken_at);
CREATE INDEX IF NOT EXISTS idx_photo_sha256 ON photo (sha256);
CREATE INDEX IF NOT EXISTS idx_photo_folder ON photo (folder);
CREATE INDEX IF NOT EXISTS idx_photo_group ON photo (group_id);
`;

/** Columns written by a scan, with their record property. */
const SCANNED_COLUMNS: [column: string, property: keyof ScannedFile][] = [
  ['path', 'path'],
  ['folder', 'folder'],
  ['file_name', 'fileName'],
  ['file_size', 'fileSize'],
  ['file_mtime', 'fileMtime'],
  ['sha256', 'sha256'],
  ['width', 'width'],
  ['height', 'height'],
  ['taken_at', 'takenAt'],
  ['date_source', 'dateSource'],
  ['camera', 'camera'],
  ['lens', 'lens'],
  ['focal_length', 'focalLength'],
  ['aperture', 'aperture'],
  ['exposure_time', 'exposureTime'],
  ['iso', 'iso'],
  ['latitude', 'latitude'],
  ['longitude', 'longitude'],
  ['dhash', 'dhash'],
  ['sharpness', 'sharpness'],
  ['brightness', 'brightness'],
  ['clipped_shadows', 'clippedShadows'],
  ['clipped_highlights', 'clippedHighlights'],
  ['error', 'error'],
];

/** Raw row as returned by SQLite. */
type Row = Record<string, string | number | bigint | Uint8Array | null>;

/**
 * SQLite catalog of the photos.
 */
export class Catalog {
  private constructor(
    private readonly db: DatabaseSync,
    private readonly thresholds: FlagThresholds,
  ) {}

  /**
   * Opens the catalog file, creating it and its folder when needed.
   *
   * @param file Path of the SQLite file, or `:memory:` for a throwaway catalog.
   * @param thresholds Thresholds used to compute the flags.
   * @returns The open catalog.
   */
  static open(file: string, thresholds: FlagThresholds): Catalog {
    if (file !== ':memory:') {
      mkdirSync(path.dirname(file), { recursive: true });
    }
    const db = new DatabaseSync(file);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    db.exec(SCHEMA);
    return new Catalog(db, thresholds);
  }

  /** Closes the database. */
  close(): void {
    this.db.close();
  }

  /**
   * Finds the scan state of a file, to skip it when it has not changed.
   *
   * @param filePath Absolute path of the file.
   * @returns Its id, size and modification time, or `null` when unknown.
   */
  findByPath(filePath: string): { id: number; fileSize: number; fileMtime: number; analyzed: boolean } | null {
    const row = this.db
      .prepare('SELECT id, file_size, file_mtime, sha256, error FROM photo WHERE path = ?')
      .get(filePath) as Row | undefined;
    if (!row) {
      return null;
    }
    return {
      id: Number(row.id),
      fileSize: Number(row.file_size),
      fileMtime: Number(row.file_mtime),
      analyzed: row.sha256 !== null && row.error === null,
    };
  }

  /**
   * Records what a scan learnt about a file. A known file keeps its sorting
   * decision and metadata; its export is dropped when its content changed and
   * it was not uploaded yet.
   *
   * @param file Scan result.
   * @returns The id of the photo.
   */
  saveScanned(file: ScannedFile): number {
    const now = new Date().toISOString();
    const existing = this.db.prepare('SELECT id, sha256, remote_id FROM photo WHERE path = ?').get(file.path) as
      | Row
      | undefined;
    const values: Record<string, SQLInputValue> = { scanned_at: now };
    for (const [column, property] of SCANNED_COLUMNS) {
      values[column] = toSql(file[property]);
    }

    if (!existing) {
      const columns = Object.keys(values);
      const result = this.db
        .prepare(
          `INSERT INTO photo (${columns.join(', ')}) VALUES (${columns.map((column) => `:${column}`).join(', ')})`,
        )
        .run(values);
      return Number(result.lastInsertRowid);
    }

    const id = Number(existing.id);
    const contentChanged = existing.sha256 !== file.sha256;
    const assignments = Object.keys(values).map((column) => `${column} = :${column}`);
    if (contentChanged && existing.remote_id === null) {
      assignments.push(
        'export_path = NULL',
        'export_width = NULL',
        'export_height = NULL',
        'export_size = NULL',
        'exported_at = NULL',
      );
    }
    this.db.prepare(`UPDATE photo SET ${assignments.join(', ')} WHERE id = :id`).run({ ...values, id });
    return id;
  }

  /**
   * Gives the data the grouping needs about every readable photo.
   *
   * @returns One row per readable photo.
   */
  listForGrouping(): GroupingRow[] {
    const rows = this.db
      .prepare(
        'SELECT id, sha256, taken_at, dhash, sharpness, width, height FROM photo WHERE error IS NULL ORDER BY id',
      )
      .all() as Row[];
    return rows.map((row) => ({
      id: Number(row.id),
      sha256: toStringOrNull(row.sha256),
      takenAt: toStringOrNull(row.taken_at),
      dhash: toStringOrNull(row.dhash),
      sharpness: toNumberOrNull(row.sharpness),
      pixels: Number(row.width ?? 0) * Number(row.height ?? 0),
    }));
  }

  /**
   * Replaces the duplicate and burst information of the whole catalog.
   *
   * @param duplicates Map from a copy to the photo it duplicates.
   * @param groups Map from a photo to its group and whether it is the best shot.
   */
  applyGrouping(duplicates: ReadonlyMap<number, number>, groups: ReadonlyMap<number, { groupId: number; best: boolean }>): void {
    this.transaction(() => {
      this.db.exec('UPDATE photo SET duplicate_of = NULL, group_id = NULL, group_best = 0');
      const setDuplicate = this.db.prepare('UPDATE photo SET duplicate_of = ? WHERE id = ?');
      for (const [id, original] of duplicates) {
        setDuplicate.run(original, id);
      }
      const setGroup = this.db.prepare('UPDATE photo SET group_id = ?, group_best = ? WHERE id = ?');
      for (const [id, group] of groups) {
        setGroup.run(group.groupId, group.best ? 1 : 0, id);
      }
    });
  }

  /**
   * Gets one photo.
   *
   * @param id Id of the photo.
   * @returns The photo, or `null` when the id is unknown.
   */
  get(id: number): PhotoRecord | null {
    const row = this.db.prepare(`SELECT *, ${STAGE_SQL} AS stage FROM photo WHERE id = ?`).get(id) as Row | undefined;
    return row ? toRecord(row) : null;
  }

  /**
   * Lists photos matching a filter.
   *
   * @param filter Criteria, sort order and page.
   * @returns The matching photos of the page.
   */
  list(filter: PhotoFilter = {}): PhotoRecord[] {
    const { where, params } = this.buildWhere(filter);
    const order = {
      date: 'taken_at IS NULL, taken_at, id',
      sharpness: 'sharpness IS NULL, sharpness DESC, id',
      path: 'path',
    }[filter.sort ?? 'date'];
    const limit = Math.max(1, Math.min(filter.limit ?? 50, 1000));
    const offset = Math.max(0, filter.offset ?? 0);
    const rows = this.db
      .prepare(`SELECT *, ${STAGE_SQL} AS stage FROM photo ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`)
      .all(params) as Row[];
    return rows.map(toRecord);
  }

  /**
   * Counts the photos matching a filter (sort and page are ignored).
   *
   * @param filter Criteria.
   * @returns The number of matching photos.
   */
  count(filter: PhotoFilter = {}): number {
    const { where, params } = this.buildWhere(filter);
    const row = this.db.prepare(`SELECT COUNT(*) AS n FROM photo ${where}`).get(params) as Row;
    return Number(row.n);
  }

  /**
   * Sets the sorting decision of several photos.
   *
   * @param ids Ids of the photos.
   * @param status New status.
   * @returns The number of photos updated.
   */
  setStatus(ids: readonly number[], status: PhotoStatus): number {
    let changed = 0;
    this.transaction(() => {
      const statement = this.db.prepare('UPDATE photo SET status = ? WHERE id = ?');
      for (const id of ids) {
        changed += Number(statement.run(status, id).changes);
      }
    });
    return changed;
  }

  /**
   * Records the metadata of a photo for the site. The photo becomes selected.
   *
   * @param id Id of the photo.
   * @param metadata Title, alternative text, description, category, albums and visibility.
   */
  setMetadata(id: number, metadata: PhotoMetadata): void {
    this.db
      .prepare(
        `UPDATE photo SET status = 'selected', title = :title, alt = :alt, description = :description,
          category_slug = :category, album_slugs = :albums, visible = :visible, described_at = :now WHERE id = :id`,
      )
      .run({
        id,
        title: metadata.title,
        alt: metadata.alt,
        description: metadata.description,
        category: metadata.categorySlug,
        albums: JSON.stringify(metadata.albumSlugs),
        visible: metadata.visible === null ? null : metadata.visible ? 1 : 0,
        now: new Date().toISOString(),
      });
  }

  /**
   * Records the WebP file exported for a photo.
   *
   * @param id Id of the photo.
   * @param exported Path, dimensions and size of the file.
   */
  setExport(id: number, exported: { path: string; width: number; height: number; size: number }): void {
    this.db
      .prepare(
        `UPDATE photo SET export_path = ?, export_width = ?, export_height = ?, export_size = ?, exported_at = ?
          WHERE id = ?`,
      )
      .run(exported.path, exported.width, exported.height, exported.size, new Date().toISOString(), id);
  }

  /**
   * Records that a photo is online.
   *
   * @param id Id of the photo.
   * @param remote Id and IRI of the photo on the site.
   */
  setUploaded(id: number, remote: { id: number; iri: string }): void {
    this.db
      .prepare('UPDATE photo SET remote_id = ?, remote_iri = ?, uploaded_at = ?, upload_error = NULL WHERE id = ?')
      .run(remote.id, remote.iri, new Date().toISOString(), id);
  }

  /**
   * Records why the upload of a photo failed, or clears it.
   *
   * @param id Id of the photo.
   * @param message Error message, or `null` to clear it.
   */
  setUploadError(id: number, message: string | null): void {
    this.db.prepare('UPDATE photo SET upload_error = ? WHERE id = ?').run(message, id);
  }

  /**
   * Describes the whole catalog.
   *
   * @returns Counts by stage, flag, year and folder.
   */
  summary(): CatalogSummary {
    const totals = this.db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(file_size), 0) AS bytes FROM photo').get() as Row;
    const byStage = Object.fromEntries(PHOTO_STAGES.map((stage) => [stage, 0])) as Record<PhotoStage, number>;
    for (const row of this.db
      .prepare(`SELECT ${STAGE_SQL} AS stage, COUNT(*) AS n FROM photo GROUP BY 1`)
      .all() as Row[]) {
      byStage[row.stage as PhotoStage] = Number(row.n);
    }
    const byFlag = Object.fromEntries(
      PHOTO_FLAGS.map((flag) => [flag, this.count({ flag })]),
    ) as Record<PhotoFlag, number>;
    const byYear = (
      this.db
        .prepare(
          `SELECT COALESCE(substr(taken_at, 1, 4), 'unknown') AS year, COUNT(*) AS n FROM photo GROUP BY 1 ORDER BY 1`,
        )
        .all() as Row[]
    ).map((row) => ({ year: String(row.year), count: Number(row.n) }));
    const topFolders = (
      this.db.prepare('SELECT folder, COUNT(*) AS n FROM photo GROUP BY folder ORDER BY n DESC LIMIT 20').all() as Row[]
    ).map((row) => ({ folder: String(row.folder), count: Number(row.n) }));

    return {
      total: Number(totals.n),
      totalBytes: Number(totals.bytes),
      byStage,
      byFlag,
      byYear,
      topFolders,
    };
  }

  /**
   * Computes the flags of a photo.
   *
   * @param photo The photo.
   * @returns Its flags, in the order of {@link PHOTO_FLAGS}.
   */
  flagsOf(photo: PhotoRecord): PhotoFlag[] {
    const flags: PhotoFlag[] = [];
    if (photo.duplicateOf !== null) flags.push('duplicate');
    if (photo.groupId !== null && !photo.groupBest) flags.push('similar');
    if (photo.groupId !== null && photo.groupBest) flags.push('best_of_group');
    if (photo.sharpness !== null && photo.sharpness < this.thresholds.blurThreshold) flags.push('blurry');
    if (photo.width !== null && photo.height !== null && (photo.width < API_MIN_WIDTH || photo.height < API_MIN_HEIGHT)) {
      flags.push('too_small');
    }
    if (photo.brightness !== null && photo.brightness < DARK_BRIGHTNESS) flags.push('dark');
    if (photo.clippedHighlights !== null && photo.clippedHighlights > OVEREXPOSED_SHARE) flags.push('overexposed');
    if (photo.error !== null) flags.push('unreadable');
    if (photo.dateSource === 'file') flags.push('no_date');
    return flags;
  }

  /**
   * Runs a function inside a transaction, rolled back if it throws.
   *
   * @param work Function to run.
   */
  private transaction(work: () => void): void {
    this.db.exec('BEGIN');
    try {
      work();
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /**
   * Turns a filter into a WHERE clause and its parameters.
   *
   * @param filter Criteria.
   * @returns The clause (empty when there is no criterion) and its named parameters.
   */
  private buildWhere(filter: PhotoFilter): { where: string; params: Record<string, SQLInputValue> } {
    const conditions: string[] = [];
    const params: Record<string, SQLInputValue> = {};

    if (filter.ids !== undefined) {
      const ids = filter.ids.filter((id) => Number.isInteger(id));
      conditions.push(ids.length === 0 ? '0' : `id IN (${ids.join(', ')})`);
    }
    if (filter.stage !== undefined) {
      conditions.push(`(${STAGE_SQL}) = :stage`);
      params.stage = filter.stage;
    }
    if (filter.flag !== undefined) {
      conditions.push(this.flagCondition(filter.flag, params));
    }
    if (filter.folder !== undefined) {
      const folder = path.resolve(filter.folder);
      conditions.push(`(folder LIKE :folderExact ESCAPE '\\' OR folder LIKE :folderPrefix ESCAPE '\\')`);
      params.folderExact = escapeLike(folder);
      params.folderPrefix = `${escapeLike(folder.endsWith(path.sep) ? folder : folder + path.sep)}%`;
    }
    if (filter.from !== undefined) {
      conditions.push('taken_at >= :from');
      params.from = filter.from;
    }
    if (filter.to !== undefined) {
      conditions.push('taken_at <= :to');
      params.to = `${filter.to}T23:59:59`;
    }
    if (filter.groupId !== undefined) {
      conditions.push('group_id = :groupId');
      params.groupId = filter.groupId;
    }
    if (filter.bestOnly) {
      conditions.push('duplicate_of IS NULL AND (group_id IS NULL OR group_best = 1) AND error IS NULL');
    }
    if (filter.minSharpness !== undefined) {
      conditions.push('sharpness >= :minSharpness');
      params.minSharpness = filter.minSharpness;
    }

    return { where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', params };
  }

  /**
   * SQL condition of a flag; must match {@link flagsOf}.
   *
   * @param flag The flag.
   * @param params Parameters of the query, completed when the condition needs one.
   * @returns The condition.
   */
  private flagCondition(flag: PhotoFlag, params: Record<string, SQLInputValue>): string {
    switch (flag) {
      case 'duplicate':
        return 'duplicate_of IS NOT NULL';
      case 'similar':
        return '(group_id IS NOT NULL AND group_best = 0)';
      case 'best_of_group':
        return '(group_id IS NOT NULL AND group_best = 1)';
      case 'blurry':
        params.blurThreshold = this.thresholds.blurThreshold;
        return '(sharpness IS NOT NULL AND sharpness < :blurThreshold)';
      case 'too_small':
        return `(width IS NOT NULL AND height IS NOT NULL AND (width < ${API_MIN_WIDTH} OR height < ${API_MIN_HEIGHT}))`;
      case 'dark':
        return `(brightness IS NOT NULL AND brightness < ${DARK_BRIGHTNESS})`;
      case 'overexposed':
        return `(clipped_highlights IS NOT NULL AND clipped_highlights > ${OVEREXPOSED_SHARE})`;
      case 'unreadable':
        return 'error IS NOT NULL';
      case 'no_date':
        return "date_source = 'file'";
    }
  }
}

/**
 * Converts a JavaScript value into a value SQLite accepts.
 *
 * @param value Value to store.
 * @returns The same value, with `undefined` as `null` and booleans as 0 or 1.
 */
function toSql(value: unknown): SQLInputValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' || typeof value === 'string' || typeof value === 'bigint') return value;
  throw new TypeError(`Cannot store a value of type ${typeof value} in the catalog.`);
}

/**
 * Escapes the wildcards of a LIKE pattern, with a backslash as escape character.
 *
 * @param value Literal text.
 * @returns The text, safe inside a LIKE pattern.
 */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/** @returns The value as a string, or `null`. */
function toStringOrNull(value: Row[string] | undefined): string | null {
  return value === null || value === undefined ? null : String(value);
}

/** @returns The value as a number, or `null`. */
function toNumberOrNull(value: Row[string] | undefined): number | null {
  return value === null || value === undefined ? null : Number(value);
}

/**
 * Maps a database row to a photo.
 *
 * @param row Row selected with the stage column.
 * @returns The photo.
 */
function toRecord(row: Row): PhotoRecord {
  const albums = toStringOrNull(row.album_slugs);
  return {
    id: Number(row.id),
    path: String(row.path),
    folder: String(row.folder),
    fileName: String(row.file_name),
    fileSize: Number(row.file_size),
    fileMtime: Number(row.file_mtime),
    sha256: toStringOrNull(row.sha256),
    width: toNumberOrNull(row.width),
    height: toNumberOrNull(row.height),
    takenAt: toStringOrNull(row.taken_at),
    dateSource: toStringOrNull(row.date_source) as ScannedFile['dateSource'],
    camera: toStringOrNull(row.camera),
    lens: toStringOrNull(row.lens),
    focalLength: toNumberOrNull(row.focal_length),
    aperture: toNumberOrNull(row.aperture),
    exposureTime: toNumberOrNull(row.exposure_time),
    iso: toNumberOrNull(row.iso),
    latitude: toNumberOrNull(row.latitude),
    longitude: toNumberOrNull(row.longitude),
    dhash: toStringOrNull(row.dhash),
    sharpness: toNumberOrNull(row.sharpness),
    brightness: toNumberOrNull(row.brightness),
    clippedShadows: toNumberOrNull(row.clipped_shadows),
    clippedHighlights: toNumberOrNull(row.clipped_highlights),
    error: toStringOrNull(row.error),
    duplicateOf: toNumberOrNull(row.duplicate_of),
    groupId: toNumberOrNull(row.group_id),
    groupBest: Number(row.group_best) === 1,
    status: String(row.status) as PhotoStatus,
    title: toStringOrNull(row.title),
    alt: toStringOrNull(row.alt),
    description: toStringOrNull(row.description),
    categorySlug: toStringOrNull(row.category_slug),
    albumSlugs: albums ? (JSON.parse(albums) as string[]) : [],
    visible: row.visible === null || row.visible === undefined ? null : Number(row.visible) === 1,
    describedAt: toStringOrNull(row.described_at),
    exportPath: toStringOrNull(row.export_path),
    exportWidth: toNumberOrNull(row.export_width),
    exportHeight: toNumberOrNull(row.export_height),
    exportSize: toNumberOrNull(row.export_size),
    exportedAt: toStringOrNull(row.exported_at),
    remoteId: toNumberOrNull(row.remote_id),
    remoteIri: toStringOrNull(row.remote_iri),
    uploadedAt: toStringOrNull(row.uploaded_at),
    uploadError: toStringOrNull(row.upload_error),
    scannedAt: String(row.scanned_at),
    stage: String(row.stage) as PhotoStage,
  };
}
