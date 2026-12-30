/**
 * Isolated target Express application bootstrapper.
 * Spawned as a child process by TestRunnerService with ephemeral PORT & .env.test.
 * Supports:
 *   1. Standard Express entry files exporting `app` (ESM default/named or CommonJS)
 *   2. Server entry files that invoke `app.listen(process.env.PORT)` directly
 *   3. Route-only Express repositories (mounts discovered router files onto a fresh Express app)
 */
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const entryFile = process.env.TEST360_ENTRY_FILE || '';
const routeFilesJson = process.env.TEST360_ROUTE_FILES || '[]';
const port = Number(process.env.PORT || 0);
const host = '127.0.0.1';

const isPortOpen = (p) =>
  new Promise((resolve) => {
    const sock = net.createConnection({ port: p, host });
    sock.once('connect', () => {
      sock.destroy();
      resolve(true);
    });
    sock.once('error', () => {
      sock.destroy();
      resolve(false);
    });
  });

const isExpressApp = (candidate) =>
  typeof candidate === 'function' &&
  typeof candidate.use === 'function' &&
  (typeof candidate.handle === 'function' || typeof candidate.listen === 'function');

async function loadModule(filePath) {
  try {
    return await import(pathToFileURL(filePath).href);
  } catch (esmErr) {
    try {
      const req = createRequire(import.meta.url);
      return req(filePath);
    } catch (cjsErr) {
      throw new Error(`Failed to load ${path.basename(filePath)}: ${esmErr.message || cjsErr.message}`);
    }
  }
}

async function mountDiscoveredRoutesFallback(routeFiles) {
  const expressMod = await import('express');
  const express = expressMod.default || expressMod;
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.get('/__test360_health', (_req, res) => res.json({ ok: true }));

  // Connect mongoose if available and MONGO_URI provided
  if (process.env.MONGO_URI) {
    try {
      const mongooseMod = await import('mongoose');
      const mongoose = mongooseMod.default || mongooseMod;
      if (mongoose.connection.readyState === 0) {
        await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
        console.log('[BOOT] Connected ephemeral MongoDB for route-mount mode');
      }
    } catch (dbErr) {
      console.warn(`[BOOT] MongoDB connection skipped: ${dbErr.message}`);
    }
  }

  let mounted = 0;
  for (const rf of routeFiles) {
    const filePath = typeof rf === 'string' ? rf : rf?.file;
    const prefix = typeof rf === 'object' && rf?.prefix ? rf.prefix : '/';
    if (!filePath) continue;
    try {
      const mod = await loadModule(filePath);
      const router = mod?.default || mod?.router || mod;
      if (typeof router === 'function') {
        app.use(prefix, router);
        mounted += 1;
        console.log(`[BOOT] Mounted router: ${path.basename(filePath)} at ${prefix}`);
      }
    } catch (err) {
      console.warn(`[BOOT] Could not mount ${path.basename(filePath)}: ${err.message}`);
    }
  }

  if (mounted === 0) {
    console.warn('[BOOT] No Express routers could be auto-mounted; serving health endpoint only.');
  }

  // Global error handler so unhandled async/sync throws return JSON 500 with stack details
  app.use((err, _req, res, _next) => {
    console.error(`[TARGET-ERR] ${err?.stack || err?.message || err}`);
    res.status(err?.status || 500).json({ error: err?.message || 'Internal Server Error' });
  });

  return app;
}

async function main() {
  let app = null;

  if (entryFile) {
    console.log(`[BOOT] Loading Express entry: ${entryFile}`);
    const mod = await loadModule(entryFile);

    // Give self-starting server.js a brief moment to bind to process.env.PORT
    await new Promise((r) => setTimeout(r, 600));
    if (await isPortOpen(port)) {
      console.log(`[BOOT] Target entry bound directly to http://${host}:${port}`);
      return;
    }

    const candidates = [mod?.default, mod?.app, mod?.server, mod];
    app = candidates.find(isExpressApp) || null;
  }

  if (!app) {
    const routeFiles = JSON.parse(routeFilesJson);
    if (routeFiles.length > 0) {
      app = await mountDiscoveredRoutesFallback(routeFiles);
    }
  }

  if (!app) {
    console.error('[BOOT] Could not resolve a runnable Express app or router.');
    process.exit(1);
  }

  // Ensure error handler logs real traces
  const server = http.createServer(app);
  server.listen(port, host, () => {
    console.log(`[BOOT] Target Express app listening on http://${host}:${port}`);
  });
}

process.on('uncaughtException', (err) => {
  console.error(`[UNCAUGHT] ${err?.stack || err?.message || err}`);
});

process.on('unhandledRejection', (reason) => {
  console.error(`[UNHANDLED_REJECTION] ${reason?.stack || reason?.message || reason}`);
});

main().catch((err) => {
  console.error(`[BOOT_FATAL] ${err?.stack || err?.message || err}`);
  process.exit(1);
});
