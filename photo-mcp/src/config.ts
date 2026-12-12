/**
 * Runtime configuration of the photo MCP server, read from environment
 * variables. A `.env` file at the package root is loaded first when it
 * exists, so the same settings apply whether the server is started by an MCP
 * client (Claude Code, Claude Desktop, MCP Inspector) or by the CLI.
 */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Root folder of the package (the folder that holds `package.json`). */
export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Smallest width the LL Studio API accepts for a photo, in pixels. */
export const API_MIN_WIDTH = 800;

/** Smallest height the LL Studio API accepts for a photo, in pixels. */
export const API_MIN_HEIGHT = 600;

/** Largest width or height the LL Studio API accepts, in pixels. */
export const API_MAX_EDGE = 8000;

/**
 * Largest file the API accepts. Symfony reads "8M" as 8,000,000 bytes; the
 * exporter aims a little below to keep a margin.
 */
export const API_MAX_BYTES = 8_000_000;

/** Settings of the connection to the LL Studio API. */
export interface ApiConfig {
  /** Base URL of the API, without the `/api` suffix, e.g. `http://localhost:8000`. */
  url: string;
  /** E-mail address of an administrator account. Needed to upload. */
  email: string | undefined;
  /** Password of that account. Never logged nor returned by a tool. */
  password: string | undefined;
}

/** Full configuration of the server. */
export interface Config {
  /** Folders the server may read. A scan outside of them is refused. */
  roots: string[];
  /** Folder of the catalog database. */
  dataDir: string;
  /** Folder where the WebP files are written before the upload. */
  exportDir: string;
  /** Longest edge of an exported WebP, in pixels. */
  maxEdge: number;
  /** WebP quality of the export, from 1 to 100. */
  webpQuality: number;
  /** Two shots taken at most this many seconds apart may belong to the same burst. */
  burstSeconds: number;
  /** Largest Hamming distance between two perceptual hashes of the same burst. */
  similarDistance: number;
  /** Under this sharpness score, a photo is flagged as blurry. */
  blurThreshold: number;
  /** Whether a photo is published as visible when its metadata does not say. */
  defaultVisible: boolean;
  /** Connection to the LL Studio API. */
  api: ApiConfig;
}

/**
 * Loads `.env` from the package root into `process.env`, if the file exists.
 * Variables already set in the environment keep their value.
 *
 * @param file Path of the file to load; defaults to `<package>/.env`.
 * @returns Whether a file was loaded.
 */
export function loadEnvFile(file: string = path.join(PACKAGE_ROOT, '.env')): boolean {
  if (!existsSync(file)) {
    return false;
  }
  process.loadEnvFile(file);
  return true;
}

/**
 * Builds the configuration from environment variables.
 *
 * @param env Variables to read; `process.env` by default.
 * @returns The validated configuration.
 * @throws {Error} When a numeric variable is out of its range.
 */
export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = path.resolve(env.PHOTO_MCP_DATA_DIR?.trim() || path.join(homedir(), '.ll-studio-photo-mcp'));

  return {
    roots: splitList(env.PHOTO_MCP_ROOTS).map((root) => path.resolve(root)),
    dataDir,
    exportDir: path.resolve(env.PHOTO_MCP_EXPORT_DIR?.trim() || path.join(dataDir, 'export')),
    maxEdge: readInteger(env, 'PHOTO_MCP_MAX_EDGE', 2560, API_MIN_WIDTH, API_MAX_EDGE),
    webpQuality: readInteger(env, 'PHOTO_MCP_WEBP_QUALITY', 82, 50, 100),
    burstSeconds: readInteger(env, 'PHOTO_MCP_BURST_SECONDS', 3, 0, 3600),
    similarDistance: readInteger(env, 'PHOTO_MCP_SIMILAR_DISTANCE', 10, 0, 64),
    blurThreshold: readInteger(env, 'PHOTO_MCP_BLUR_THRESHOLD', 60, 0, 100_000),
    defaultVisible: readBoolean(env, 'PHOTO_MCP_DEFAULT_VISIBLE', true),
    api: {
      url: (env.LL_STUDIO_API_URL?.trim() || 'http://localhost:8000').replace(/\/+$/, ''),
      email: env.LL_STUDIO_ADMIN_EMAIL?.trim() || undefined,
      password: env.LL_STUDIO_ADMIN_PASSWORD || undefined,
    },
  };
}

/**
 * Tells whether a path lies inside one of the allowed roots. The comparison
 * ignores case on Windows, where file names are case-insensitive.
 *
 * @param candidate Path to check.
 * @param roots Allowed folders.
 * @returns `true` when the path is one of the roots or lies below one.
 */
export function isInsideRoots(candidate: string, roots: readonly string[]): boolean {
  const resolved = path.resolve(candidate);
  return roots.some((root) => isInside(resolved, root));
}

/**
 * Tells whether `candidate` is `parent` itself or lies below it.
 *
 * @param candidate Absolute path to check.
 * @param parent Absolute folder.
 * @returns `true` when `candidate` is inside `parent`.
 */
export function isInside(candidate: string, parent: string): boolean {
  const normalize = (value: string): string =>
    process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
  const relative = path.relative(normalize(parent), normalize(candidate));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * Splits a list of paths separated by semicolons or new lines.
 *
 * @param value Raw value of the variable.
 * @returns The non-empty, trimmed items.
 */
function splitList(value: string | undefined): string[] {
  return (value ?? '')
    .split(/[;\n]/)
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/**
 * Reads an integer variable and checks its range.
 *
 * @param env Variables to read.
 * @param name Name of the variable.
 * @param fallback Value used when the variable is unset or empty.
 * @param min Smallest accepted value.
 * @param max Largest accepted value.
 * @returns The integer value.
 * @throws {Error} When the value is not an integer within the range.
 */
function readInteger(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name]?.trim();
  if (!raw) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}, got "${raw}".`);
  }
  return value;
}

/**
 * Reads a boolean variable ("true"/"false", "1"/"0", "yes"/"no").
 *
 * @param env Variables to read.
 * @param name Name of the variable.
 * @param fallback Value used when the variable is unset or empty.
 * @returns The boolean value.
 * @throws {Error} When the value is not a recognised boolean.
 */
function readBoolean(env: NodeJS.ProcessEnv, name: string, fallback: boolean): boolean {
  const raw = env[name]?.trim().toLowerCase();
  if (!raw) {
    return fallback;
  }
  if (['true', '1', 'yes'].includes(raw)) {
    return true;
  }
  if (['false', '0', 'no'].includes(raw)) {
    return false;
  }
  throw new Error(`${name} must be true or false, got "${raw}".`);
}
