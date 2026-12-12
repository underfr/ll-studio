#!/usr/bin/env node
/**
 * Entry point of the MCP server over stdio, as started by Claude Code,
 * Claude Desktop or MCP Inspector. Nothing may be written to stdout except
 * the protocol: diagnostics go to stderr.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import sharp from 'sharp';

import { loadEnvFile, readConfig } from './config.js';
import { createContext, createServer } from './server.js';

// Keep no file open between two operations: on Windows an open handle stops
// the user from moving or deleting the originals while the server runs.
sharp.cache({ files: 0 });
loadEnvFile();
const context = createContext(readConfig());
const server = createServer(context);

const shutdown = async (): Promise<void> => {
  await server.close();
  context.catalog.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

await server.connect(new StdioServerTransport());
console.error(`LL Studio photo MCP server ready, catalog in ${context.config.dataDir}.`);
