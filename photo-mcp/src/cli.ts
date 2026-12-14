#!/usr/bin/env node
/**
 * Command line of the photo workflow, for the long batch steps that do not
 * need a model: scanning hundreds of gigabytes, exporting and uploading the
 * photos already described. It shares the catalog of the MCP server.
 *
 * Usage: photo-mcp <command> [options]; run without a command for the help.
 */
import { parseArgs } from 'node:util';

import sharp from 'sharp';

import { isInsideRoots, loadEnvFile, readConfig } from './config.js';
import { scanFolder, type ScanProgress } from './scanner.js';
import { createContext, formatBytes } from './server.js';
import { exportPhotos, uploadPhotos } from './workflow.js';

const HELP = `LL Studio photo workflow

Usage: photo-mcp <command> [options]

Commands:
  scan <folder> [--rescan]     Index a folder inside PHOTO_MCP_ROOTS
  summary                      Counts of the catalog
  export [--limit N]           Export described photos to WebP (100 by default)
  upload [--limit N] [--yes]   Publish ready photos (10 by default); without --yes, only shows the plan
  config                       Show the configuration (without the password)

Settings come from photo-mcp/.env; see .env.example.`;

// Keep no file open between two operations (see index.ts).
sharp.cache({ files: 0 });
loadEnvFile();
const config = readConfig();
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    rescan: { type: 'boolean', default: false },
    limit: { type: 'string' },
    yes: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});
const [command, argument] = positionals;

if (values.help || command === undefined) {
  console.log(HELP);
  process.exit(0);
}

const context = createContext(config);
const limit = (fallback: number): number => {
  const value = Number(values.limit ?? fallback);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`--limit must be a positive integer, got "${values.limit}".`);
  }
  return value;
};

try {
  switch (command) {
    case 'scan': {
      if (!argument) throw new Error('Give the folder to scan: photo-mcp scan <folder>.');
      if (!isInsideRoots(argument, config.roots)) {
        throw new Error(`${argument} is outside PHOTO_MCP_ROOTS (${config.roots.join('; ') || 'empty'}).`);
      }
      const controller = new AbortController();
      process.on('SIGINT', () => controller.abort());
      let last = 0;
      const result = await scanFolder(argument, context.catalog, {
        burstSeconds: config.burstSeconds,
        similarDistance: config.similarDistance,
        excludedFolders: [config.exportDir, config.dataDir],
        rescan: values.rescan,
        signal: controller.signal,
        onProgress: (progress) => {
          if (Date.now() - last > 1000) {
            last = Date.now();
            process.stderr.write(`\r${formatProgress(progress)}   `);
          }
        },
      });
      process.stderr.write(`\r${formatProgress(result)}   \n`);
      if (result.unsupported > 0) {
        console.log(`${result.unsupported} RAW or HEIC files were not read (e.g. ${result.unsupportedExamples[0]}).`);
      }
      if (result.error) throw new Error(result.error);
      break;
    }
    case 'summary': {
      console.log(JSON.stringify(context.catalog.summary(), null, 2));
      break;
    }
    case 'export': {
      const summary = await exportPhotos(context, { limit: limit(100) });
      for (const item of summary.exported) console.log(`#${item.id} ${formatBytes(item.size)} ${item.path}`);
      for (const item of [...summary.skipped, ...summary.failed]) console.log(`#${item.id} ${item.reason}`);
      console.log(`${summary.exported.length} exported, ${summary.failed.length} failed, ${summary.remaining} left.`);
      break;
    }
    case 'upload': {
      const summary = await uploadPhotos(context, { limit: limit(10), dryRun: !values.yes });
      for (const item of summary.uploaded) {
        console.log(`#${item.id} "${item.title}" ${item.category} ${item.albums.join(', ')}`);
      }
      for (const item of [...summary.skipped, ...summary.failed]) console.log(`#${item.id} ${item.reason}`);
      for (const item of summary.albumErrors) console.log(`album ${item.album}: ${item.reason}`);
      console.log(
        summary.dryRun
          ? `${summary.uploaded.length} would be published on ${config.api.url}. Run again with --yes to publish.`
          : `${summary.uploaded.length} published on ${config.api.url}, ${summary.failed.length} failed.`,
      );
      break;
    }
    case 'config': {
      console.log(
        JSON.stringify(
          { ...config, api: { ...config.api, password: config.api.password ? '(set)' : '(not set)' } },
          null,
          2,
        ),
      );
      break;
    }
    default:
      throw new Error(`Unknown command "${command}".\n\n${HELP}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  context.catalog.close();
}

/**
 * One line of scan progress.
 *
 * @param progress The progress.
 * @returns The line.
 */
function formatProgress(progress: Readonly<ScanProgress>): string {
  const handled = progress.analyzed + progress.unchanged + progress.failed;
  return (
    `${progress.state}: ${handled}/${progress.discovered} images, ${progress.analyzed} measured, ` +
    `${progress.unchanged} unchanged, ${progress.failed} unreadable, ${formatBytes(progress.bytesRead)} read`
  );
}
