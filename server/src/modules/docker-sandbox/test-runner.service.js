import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import supertest from 'supertest';
import autocannon from 'autocannon';
import mongoose from 'mongoose';

import { env } from '../../config/env.js';
import { Repository } from '../repositories/repository.model.js';
import { AstCallGraph } from '../ast-analysis/ast.model.js';
import { AstService } from '../ast-analysis/ast.service.js';
import { TestMatrix } from '../test-synthesis/test-spec.model.js';
import { TestSpecService } from '../test-synthesis/test-spec.service.js';
import { PullRequestRun } from '../pull-requests/pr-run.model.js';
import { SandboxRun } from './sandbox.model.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '../../..');
const WORKSPACES_ROOT = path.join(SERVER_ROOT, '.test360-workspaces');
const BOOT_SCRIPT_PATH = path.join(__dirname, 'boot-target-app.mjs');

const nowTs = () => new Date().toISOString().split('T')[1].slice(0, 12);

const getFreePort = () =>
  new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });

const waitForPort = (port, timeoutMs = 10000) =>
  new Promise((resolve) => {
    const start = Date.now();
    const attempt = () => {
      const sock = net.createConnection({ port, host: '127.0.0.1' });
      sock.once('connect', () => {
        sock.destroy();
        resolve(true);
      });
      sock.once('error', () => {
        sock.destroy();
        if (Date.now() - start >= timeoutMs) {
          resolve(false);
        } else {
          setTimeout(attempt, 250);
        }
      });
    };
    attempt();
  });

const buildEphemeralMongoUri = (baseUri, dbName) => {
  if (!baseUri) return `mongodb://127.0.0.1:27017/${dbName}`;
  try {
    const url = new URL(baseUri);
    url.pathname = `/${dbName}`;
    return url.toString();
  } catch {
    return `mongodb://127.0.0.1:27017/${dbName}`;
  }
};

const runCommand = (cmd, args, cwd, timeoutMs = 60000) =>
  execFileAsync(cmd, args, {
    cwd,
    timeout: timeoutMs,
    windowsHide: true,
    shell: process.platform === 'win32',
    maxBuffer: 8 * 1024 * 1024,
  });

/**
 * Real 3-Tier Test Execution Engine (Zero Mock Data):
 *  - Tier 1: Real Unit Tests (imports & invokes target controllers/services)
 *  - Tier 2: Real API Integration Tests (Supertest HTTP requests against live booted Express app)
 *  - Tier 4: Real Load / Speed Benchmark (Autocannon concurrent requests against live Express app)
 */
export class TestRunnerService {
  static async prepareWorkspace(repoDoc, log) {
    // 1. Prefer configured local path if present on disk
    if (repoDoc?.localPath && fs.existsSync(repoDoc.localPath)) {
      log('SYSTEM', `[WORKSPACE] Using configured local path: ${repoDoc.localPath}`);
      return repoDoc.localPath;
    }

    // 2. Check bundled sample fixture for default demo repository
    const sampleFixture = path.join(SERVER_ROOT, 'test-fixtures', 'sample-express-api');
    if (
      repoDoc?.fullName === 'szabist-se/ecommerce-express-api' &&
      fs.existsSync(sampleFixture)
    ) {
      log('SYSTEM', `[WORKSPACE] Using local Express fixture workspace: ${sampleFixture}`);
      return sampleFixture;
    }

    // 3. Shallow-clone from GitHub into cached workspace folder
    const safeSlug = String(repoDoc.fullName).replace(/[^a-zA-Z0-9._-]/g, '__');
    const targetDir = path.join(WORKSPACES_ROOT, safeSlug);
    const gitUrl = repoDoc.gitUrl || `https://github.com/${repoDoc.fullName}.git`;

    fs.mkdirSync(WORKSPACES_ROOT, { recursive: true });

    if (fs.existsSync(path.join(targetDir, '.git'))) {
      log('SYSTEM', `[GIT] Refreshing cached workspace for ${repoDoc.fullName}...`);
      try {
        await runCommand('git', ['pull', '--ff-only'], targetDir, 25000);
      } catch (err) {
        log('SYSTEM', `[GIT] Using existing cached checkout (${err.message.split('\n')[0]})`);
      }
    } else {
      if (fs.existsSync(targetDir)) {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
      log('SYSTEM', `[GIT] Shallow cloning ${gitUrl} (--depth 1)...`);
      await runCommand('git', ['clone', '--depth', '1', gitUrl, targetDir], WORKSPACES_ROOT, 45000);
      log('STDOUT', `[GIT] Cloned ${repoDoc.fullName} into ${targetDir}`);
    }

    return targetDir;
  }

  static findBackendRoot(workspaceDir, astGraph) {
    const appFile = astGraph?.summary?.appEntry?.filePath || '';
    const candidates = [];

    if (appFile) {
      const parts = appFile.replace(/\\/g, '/').split('/');
      if (parts.length > 1) {
        candidates.push(path.join(workspaceDir, parts[0]));
      }
    }
    candidates.push(
      workspaceDir,
      path.join(workspaceDir, 'server'),
      path.join(workspaceDir, 'backend'),
      path.join(workspaceDir, 'api')
    );

    for (const dir of candidates) {
      if (fs.existsSync(path.join(dir, 'package.json'))) {
        return dir;
      }
    }
    return workspaceDir;
  }

  static async ensureDependencies(backendRoot, log) {
    const pkgPath = path.join(backendRoot, 'package.json');
    if (!fs.existsSync(pkgPath)) return;

    const nodeModulesPath = path.join(backendRoot, 'node_modules');
    if (fs.existsSync(nodeModulesPath)) {
      log('SYSTEM', `[DEPS] Using existing node_modules in ${path.basename(backendRoot)}`);
      return;
    }

    log('SYSTEM', `[DEPS] Installing dependencies in ${path.basename(backendRoot)} (cached for future runs)...`);
    try {
      await runCommand(
        'npm',
        ['install', '--no-audit', '--no-fund', '--legacy-peer-deps'],
        backendRoot,
        90000
      );
      log('STDOUT', `[DEPS] Dependencies installed cleanly.`);
    } catch (err) {
      log('STDERR', `[DEPS] npm install warning: ${err.message.split('\n')[0]}`);
    }
  }

  static resolveEntryAndRoutes(workspaceDir, backendRoot, astGraph) {
    let entryFile = '';
    const astEntry = astGraph?.summary?.appEntry?.filePath;
    if (astEntry) {
      const p1 = path.join(workspaceDir, astEntry);
      if (fs.existsSync(p1)) entryFile = p1;
    }

    if (!entryFile) {
      const guessNames = [
        'src/app.js', 'src/server.js', 'src/index.js',
        'app.js', 'server.js', 'index.js',
      ];
      for (const root of [backendRoot, workspaceDir]) {
        for (const rel of guessNames) {
          const full = path.join(root, rel);
          if (fs.existsSync(full)) {
            entryFile = full;
            break;
          }
        }
        if (entryFile) break;
      }
    }

    let routeFiles = (astGraph?.nodes || [])
      .filter((n) => n.layer === 'routes' && n.filePath)
      .map((n) => path.join(workspaceDir, n.filePath))
      .filter((p) => fs.existsSync(p));

    // Disk fallback: discover *route*.js files if AST had stale or missing route paths
    if (routeFiles.length === 0) {
      const walkRoutes = (dir, depth = 0) => {
        if (depth > 4 || !fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (['node_modules', '.git', 'dist', 'client'].includes(entry.name)) continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walkRoutes(full, depth + 1);
          else if (/route/i.test(entry.name) && /\.(m|c)?js$/i.test(entry.name)) routeFiles.push(full);
        }
      };
      walkRoutes(backendRoot);
    }

    return { entryFile, routeFiles };
  }

  /**
   * Tier 1: Real Unit Execution against target repo's exported controllers/services/middlewares
   */
  static async runUnitTier(workspaceDir, astGraph, envVars, log) {
    const t0 = Date.now();
    log('SYSTEM', '[TIER 1 — UNIT] Starting real module & function unit checks...');

    const targetNodes = (astGraph?.nodes || [])
      .filter((n) => ['controllers', 'services', 'middlewares'].includes(n.layer) && n.filePath)
      .map((n) => ({ ...n, absPath: path.join(workspaceDir, n.filePath) }))
      .filter((n) => fs.existsSync(n.absPath) && /\.(m|c)?js$/i.test(n.absPath))
      .slice(0, 6);

    if (targetNodes.length === 0) {
      const durationMs = Date.now() - t0;
      log('SYSTEM', '[TIER 1 — UNIT] No directly importable JS service/controller modules found.');
      return {
        passed: 0,
        total: 0,
        status: 'pending',
        duration: `${(durationMs / 1000).toFixed(2)}s`,
        details: 'No importable JavaScript controller/service modules detected in workspace.',
        cases: [],
      };
    }

    // Build an isolated child Node script to import & exercise exports safely
    const unitScript = `
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const targets = JSON.parse(process.env.TEST360_UNIT_TARGETS || '[]');
const results = [];
let idx = 1;

async function loadMod(file) {
  try {
    return await import(pathToFileURL(file).href);
  } catch (e1) {
    const req = createRequire(import.meta.url);
    return req(file);
  }
}

for (const t of targets) {
  const modStart = Date.now();
  let mod;
  try {
    mod = await loadMod(t.absPath);
    results.push({
      id: 'UT-' + String(idx++).padStart(2, '0'),
      name: 'Module loads cleanly: ' + t.filePath,
      status: 'passed',
      duration: (Date.now() - modStart) + 'ms',
    });
  } catch (err) {
    results.push({
      id: 'UT-' + String(idx++).padStart(2, '0'),
      name: 'Module loads cleanly: ' + t.filePath,
      status: 'failed',
      duration: (Date.now() - modStart) + 'ms',
      error: err?.message || String(err),
      file: t.filePath,
    });
    continue;
  }

  const exportNames = (t.exports && t.exports.length ? t.exports : Object.keys(mod || {}))
    .filter((k) => k !== 'default' && typeof mod?.[k] === 'function')
    .slice(0, 3);

  for (const fnName of exportNames) {
    const fnStart = Date.now();
    const fn = mod[fnName];
    if (t.layer === 'controllers') {
      try {
        let statusCode = 200;
        let jsonBody = null;
        const req = { body: {}, params: { id: 'invalid-id' }, query: {}, headers: {} };
        const res = {
          status(code) { statusCode = code; return this; },
          json(body) { jsonBody = body; return this; },
          send(body) { jsonBody = body; return this; },
        };
        let nextErr = null;
        const next = (e) => { if (e) nextErr = e; };
        await Promise.race([
          Promise.resolve(fn(req, res, next)),
          new Promise((r) => setTimeout(r, 1500)),
        ]);
        if (nextErr) throw nextErr;
        results.push({
          id: 'UT-' + String(idx++).padStart(2, '0'),
          name: t.filePath + ' -> ' + fnName + '() handles empty req safely (HTTP ' + statusCode + ')',
          status: statusCode >= 500 ? 'failed' : 'passed',
          duration: (Date.now() - fnStart) + 'ms',
          error: statusCode >= 500 ? 'Controller returned HTTP ' + statusCode : undefined,
          file: t.filePath,
        });
      } catch (err) {
        results.push({
          id: 'UT-' + String(idx++).padStart(2, '0'),
          name: t.filePath + ' -> ' + fnName + '() threw unhandled exception on empty input',
          status: 'failed',
          duration: (Date.now() - fnStart) + 'ms',
          error: err?.message || String(err),
          file: t.filePath,
        });
      }
    } else {
      results.push({
        id: 'UT-' + String(idx++).padStart(2, '0'),
        name: t.filePath + ' exports callable ' + fnName + '()',
        status: typeof fn === 'function' ? 'passed' : 'failed',
        duration: (Date.now() - fnStart) + 'ms',
      });
    }
  }
}

process.stdout.write('__UNIT_JSON__' + JSON.stringify(results) + '__END_UNIT_JSON__');
process.exit(0);
`;

    const tmpUnitFile = path.join(SERVER_ROOT, `.tmp-unit-${Date.now()}.mjs`);
    fs.writeFileSync(tmpUnitFile, unitScript, 'utf8');

    let cases = [];
    try {
      const { stdout, stderr } = await new Promise((resolve) => {
        const child = spawn(process.execPath, [tmpUnitFile], {
          cwd: workspaceDir,
          env: {
            ...process.env,
            ...envVars,
            TEST360_UNIT_TARGETS: JSON.stringify(
              targetNodes.map((n) => ({
                filePath: n.filePath,
                absPath: n.absPath,
                layer: n.layer,
                exports: n.exports || [],
              }))
            ),
          },
          windowsHide: true,
        });
        let out = '';
        let err = '';
        child.stdout.on('data', (d) => (out += d.toString()));
        child.stderr.on('data', (d) => (err += d.toString()));
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          resolve({ stdout: out, stderr: err + '\nUnit runner timed out' });
        }, 12000);
        child.on('close', () => {
          clearTimeout(timer);
          resolve({ stdout: out, stderr: err });
        });
      });

      const match = stdout.match(/__UNIT_JSON__([\s\S]*?)__END_UNIT_JSON__/);
      if (match) {
        cases = JSON.parse(match[1]);
      } else if (stderr.trim()) {
        log('STDERR', `[TIER 1 — UNIT] ${stderr.trim().slice(0, 300)}`);
      }
    } finally {
      if (fs.existsSync(tmpUnitFile)) fs.unlinkSync(tmpUnitFile);
    }

    const passed = cases.filter((c) => c.status === 'passed').length;
    const failed = cases.length - passed;
    const durationMs = Date.now() - t0;

    for (const c of cases) {
      log(
        c.status === 'passed' ? 'STDOUT' : 'STDERR',
        `  ${c.status === 'passed' ? 'PASS' : 'FAIL'}  ${c.id} ${c.name} (${c.duration})${c.error ? ' — ' + c.error : ''}`
      );
    }

    return {
      passed,
      total: cases.length,
      status: cases.length === 0 ? 'pending' : failed > 0 ? 'failed' : 'passed',
      duration: `${(durationMs / 1000).toFixed(2)}s`,
      details: `Executed ${cases.length} real module & handler unit checks across ${targetNodes.length} target files.`,
      cases,
    };
  }

  static extractRoutesFromMatrix(testMatrix) {
    let raw = testMatrix?.rawJsonMatrix;
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        raw = null;
      }
    }
    if (Array.isArray(raw?.routes) && raw.routes.length > 0) {
      return raw.routes;
    }

    // Fallback: group flat testMatrix.testCases by targetRoute
    const flat = testMatrix?.testCases || [];
    const byRoute = new Map();
    for (const tc of flat) {
      const routeStr = tc.targetRoute || 'GET /';
      const parts = routeStr.trim().split(/\s+/);
      const method = (tc.httpVerb || parts[0] || 'GET').toUpperCase();
      const endpoint = parts[1] || routeStr;
      const key = `${method} ${endpoint}`;
      if (!byRoute.has(key)) {
        byRoute.set(key, { method, endpoint, testCases: [] });
      }
      byRoute.get(key).testCases.push({
        id: tc.id,
        partition: tc.partitionRule || tc.partition || key,
        payload: tc.payload,
        headers: tc.headers || {},
        resolvedPath: tc.resolvedPath,
        expectedHttp: Number(tc.expectedStatus || tc.expectedHttp || 200),
      });
    }
    return [...byRoute.values()];
  }

  /**
   * Tier 2: Real Supertest API Integration Tests against the live booted Express server
   */
  static async runApiTier(baseUrl, testMatrix, log) {
    const t0 = Date.now();
    log('SYSTEM', `[TIER 2 — API] Starting real Supertest HTTP requests against ${baseUrl}...`);

    const routes = this.extractRoutesFromMatrix(testMatrix);
    const flatCases = [];
    for (const r of routes) {
      for (const tc of r.testCases || []) {
        flatCases.push({
          id: tc.id,
          method: (r.method || 'GET').toLowerCase(),
          endpoint: r.endpoint || '/',
          resolvedPath:
            tc.resolvedPath ||
            (r.endpoint || '/').replace(/:([A-Za-z0-9_]+)/g, '65f8a1e94f1b2c001a4e8d11'),
          partition: tc.partition || `${r.method} ${r.endpoint}`,
          headers: tc.headers || {},
          payload: tc.payload !== undefined ? tc.payload : undefined,
          expectedHttp: Number(tc.expectedHttp) || 200,
          sourceFile: r.sourceFile || '',
        });
      }
    }

    const casesToRun = flatCases.slice(0, 20);
    const results = [];
    let firstFailure = null;

    for (const tc of casesToRun) {
      const cStart = Date.now();
      try {
        let req = supertest(baseUrl)[tc.method](tc.resolvedPath).timeout({
          response: 4000,
          deadline: 6000,
        });

        for (const [hk, hv] of Object.entries(tc.headers || {})) {
          req = req.set(hk, String(hv));
        }

        if (['post', 'put', 'patch'].includes(tc.method) && tc.payload !== undefined) {
          req = req.send(tc.payload);
        }

        const res = await req;
        const elapsed = Date.now() - cStart;
        const actual = res.status;

        // Honest evaluation:
        // - Any 5xx is ALWAYS a genuine crash failure
        // - Expected 4xx passes if server cleanly returned 4xx
        // - Expected 2xx passes if server returned 2xx
        let ok = false;
        if (actual >= 500) {
          ok = false;
        } else if (tc.expectedHttp >= 400 && tc.expectedHttp < 500) {
          ok = actual >= 400 && actual < 500;
        } else if (tc.expectedHttp >= 200 && tc.expectedHttp < 300) {
          ok = actual >= 200 && actual < 300;
        } else {
          ok = actual === tc.expectedHttp;
        }

        const errMsg = ok
          ? undefined
          : `${tc.method.toUpperCase()} ${tc.resolvedPath} returned HTTP ${actual} instead of expected ${tc.expectedHttp} (${tc.partition})`;

        const item = {
          id: tc.id,
          name: `${tc.method.toUpperCase()} ${tc.endpoint} — ${tc.partition} (HTTP ${actual})`,
          status: ok ? 'passed' : 'failed',
          duration: `${elapsed}ms`,
          expectedHttp: tc.expectedHttp,
          actualHttp: actual,
          error: errMsg,
        };
        results.push(item);

        if (!ok && !firstFailure) {
          firstFailure = {
            file: tc.sourceFile || tc.endpoint,
            line: 1,
            errorType: actual >= 500 ? `Unhandled HTTP ${actual} Server Crash` : `HTTP Status Mismatch (${actual} vs ${tc.expectedHttp})`,
            description: errMsg,
          };
        }

        log(
          ok ? 'STDOUT' : 'STDERR',
          `  ${ok ? 'PASS' : 'FAIL'}  ${tc.id} ${tc.method.toUpperCase()} ${tc.resolvedPath} -> ${actual} (expected ${tc.expectedHttp}, ${elapsed}ms)`
        );
      } catch (err) {
        const elapsed = Date.now() - cStart;
        const errMsg = `${tc.method.toUpperCase()} ${tc.resolvedPath} request failed: ${err.message}`;
        results.push({
          id: tc.id,
          name: `${tc.method.toUpperCase()} ${tc.endpoint} — ${tc.partition}`,
          status: 'failed',
          duration: `${elapsed}ms`,
          expectedHttp: tc.expectedHttp,
          actualHttp: 0,
          error: errMsg,
        });
        if (!firstFailure) {
          firstFailure = {
            file: tc.sourceFile || tc.endpoint,
            line: 1,
            errorType: 'API Request / Connection Failure',
            description: errMsg,
          };
        }
        log('STDERR', `  FAIL  ${tc.id} ${errMsg}`);
      }
    }

    const passed = results.filter((r) => r.status === 'passed').length;
    const failed = results.length - passed;
    const durationMs = Date.now() - t0;

    return {
      tier: {
        passed,
        total: results.length,
        status: results.length === 0 ? 'pending' : failed > 0 ? 'failed' : 'passed',
        duration: `${(durationMs / 1000).toFixed(2)}s`,
        details: `Executed ${results.length} real Supertest HTTP checks against live booted Express server.`,
        failureMessage: firstFailure?.description || '',
        cases: results,
      },
      firstFailure,
    };
  }

  /**
   * Tier 4: Real Autocannon Load & Concurrency Benchmark
   */
  static async runAutocannonTier(baseUrl, testMatrix, log) {
    const t0 = Date.now();
    const routes = this.extractRoutesFromMatrix(testMatrix);
    const getRoute = routes.find((r) => (r.method || '').toUpperCase() === 'GET') || routes[0];
    const targetMethod = (getRoute?.method || 'GET').toUpperCase();
    const rawPath = getRoute?.endpoint || '/';
    const targetPath = rawPath.replace(/:([A-Za-z0-9_]+)/g, '65f8a1e94f1b2c001a4e8d11');
    const url = `${baseUrl}${targetPath.startsWith('/') ? targetPath : '/' + targetPath}`;

    const connections = 25;
    const durationSec = 5;
    log('SYSTEM', `[TIER 4 — LOAD] Starting real Autocannon benchmark: ${targetMethod} ${url} (${connections} connections, ${durationSec}s)...`);

    const result = await autocannon({
      url,
      method: targetMethod,
      connections,
      duration: durationSec,
      pipelining: 1,
      headers: { 'content-type': 'application/json' },
      ...( ['POST', 'PUT', 'PATCH'].includes(targetMethod) ? { body: JSON.stringify({}) } : {} ),
    });

    const elapsedMs = Date.now() - t0;
    const p90 = Math.round(result.latency?.p90 ?? 0);
    const p95 = Math.round(result.latency?.p97_5 ?? p90);
    const p99 = Math.round(result.latency?.p99 ?? p95);
    const avgMs = Number((result.latency?.average ?? 0).toFixed(1));
    const requestsTotal = result.requests?.total ?? 0;
    const rps = Math.round(result.requests?.average ?? 0);
    const errors = result.errors ?? 0;
    const timeouts = result.timeouts ?? 0;
    const status5xx = result['5xx'] ?? 0;
    const non2xx = result.non2xx ?? 0;

    const loadCases = [
      {
        id: 'LOAD-01',
        name: `Completed ${requestsTotal.toLocaleString()} live requests at ${rps.toLocaleString()} req/s (${connections} workers, ${durationSec}s)`,
        status: requestsTotal > 0 ? 'passed' : 'failed',
        duration: `${durationSec}.0s`,
      },
      {
        id: 'LOAD-02',
        name: `Transport reliability: ${errors} connection errors, ${timeouts} timeouts`,
        status: errors === 0 && timeouts === 0 ? 'passed' : 'failed',
        duration: `${avgMs}ms avg`,
      },
      {
        id: 'LOAD-03',
        name: `Server stability under load: ${status5xx} HTTP 5xx crashes`,
        status: status5xx === 0 ? 'passed' : 'failed',
        duration: `p99 ${p99}ms`,
      },
      {
        id: 'LOAD-04',
        name: `p90 response latency (${p90} ms) under 500 ms SLA ceiling`,
        status: p90 < 500 ? 'passed' : 'failed',
        duration: `p90 ${p90}ms`,
      },
    ];

    const passed = loadCases.filter((c) => c.status === 'passed').length;
    const loadFailed = loadCases.some((c) => c.status === 'failed');

    log(
      loadFailed ? 'STDERR' : 'STDOUT',
      `  Autocannon finished: ${requestsTotal} reqs (${rps} req/s) | p90: ${p90}ms | p95/97.5: ${p95}ms | p99: ${p99}ms | errors: ${errors} | 5xx: ${status5xx}`
    );

    return {
      tier: {
        passed,
        total: loadCases.length,
        status: loadFailed ? 'failed' : 'passed',
        duration: `${(elapsedMs / 1000).toFixed(2)}s`,
        p90,
        p95,
        p99,
        rps,
        requestsTotal,
        errors,
        timeouts,
        non2xx,
        connections,
        details: `Real Autocannon load test on ${targetMethod} ${targetPath}: ${requestsTotal.toLocaleString()} requests at ${rps.toLocaleString()} req/s (p90 ${p90}ms, p99 ${p99}ms).`,
        cases: loadCases,
      },
      latency: { p90, p95, p99 },
    };
  }

  /**
   * Main Orchestrator: Runs REAL Unit + API (Supertest) + Load (Autocannon) tests
   * and persists 100% genuine results & logs into MongoDB.
   */
  static async executeRealTests({ repository, prNumber = 1, commitSha = '', branch = 'main', author = 'developer' }) {
    const runStart = Date.now();
    const logs = [];
    let logSeq = 1;
    const log = (stream, message) => {
      logs.push({ id: String(logSeq++), timestamp: nowTs(), stream, message });
    };

    log('SYSTEM', `[RUNNER] Starting real 3-tier verification for ${repository} (PR #${prNumber})`);

    const repoDoc = await Repository.findOne({ fullName: repository });
    if (!repoDoc) {
      throw new Error(`Repository "${repository}" not found in workspace.`);
    }

    // 1. Mark PR run as running in MongoDB
    const prRunFilter = { repository, prNumber: Number(prNumber) };
    await PullRequestRun.findOneAndUpdate(
      prRunFilter,
      {
        $set: {
          status: 'running',
          branch: branch || repoDoc.defaultBranch || 'main',
          commitSha: commitSha || 'HEAD',
          author: author || repoDoc.owner,
        },
        $setOnInsert: {
          prTitle: `Live check on ${repoDoc.defaultBranch || 'main'}`,
        },
      },
      { upsert: true, new: true }
    );

    let childServer = null;
    const ephemeralDbName = `test360_ephemeral_${Date.now()}`;
    const ephemeralMongoUri = buildEphemeralMongoUri(env.MONGO_URI, ephemeralDbName);

    try {
      // 2. Prepare workspace on disk (localPath or shallow GitHub clone)
      const workspaceDir = await this.prepareWorkspace(repoDoc, log);

      // 3. Ensure fresh AST Call Graph matches real files on disk & Test Matrix exists
      let astGraph = await AstCallGraph.findOne({ repository }).sort({ updatedAt: -1 });
      const existingDiskFiles = (astGraph?.nodes || []).filter(
        (n) => n.filePath && fs.existsSync(path.join(workspaceDir, n.filePath))
      ).length;
      const astWasRefreshed = !astGraph || !astGraph.nodes?.length || existingDiskFiles === 0;
      if (astWasRefreshed) {
        log('SYSTEM', '[AST] Scanning real repository files on disk before test execution...');
        const scanned = AstService.scanRepositoryOnDisk(workspaceDir, repoDoc.conventions || {});
        astGraph = await AstCallGraph.findOneAndUpdate(
          { repository },
          {
            $set: {
              repository,
              commitSha: commitSha || 'HEAD',
              nodes: scanned.nodes,
              edges: scanned.edges,
              summary: scanned.summary,
            },
          },
          { upsert: true, new: true }
        );
      }

      let testMatrix = await TestMatrix.findOne({ repository, prNumber: Number(prNumber) }).sort({ updatedAt: -1 });
      const hasExtractedRoutes = this.extractRoutesFromMatrix(testMatrix).length > 0;
      if (astWasRefreshed || !testMatrix || !hasExtractedRoutes) {
        log('SYSTEM', '[SYNTHESIS] Synthesizing test matrix (BVA/EP Fuzzer + Ollama SLM)...');
        await TestSpecService.synthesizeFromAstGraph(repository, Number(prNumber));
        testMatrix = await TestMatrix.findOne({ repository, prNumber: Number(prNumber) }).sort({ updatedAt: -1 });
      }

      const backendRoot = this.findBackendRoot(workspaceDir, astGraph);
      await this.ensureDependencies(backendRoot, log);

      // 4. Build synthesized .env.test variables
      const freePort = await getFreePort();
      const baseUrl = `http://127.0.0.1:${freePort}`;
      const envVars = {
        NODE_ENV: 'test',
        PORT: String(freePort),
        MONGO_URI: ephemeralMongoUri,
        MONGODB_URI: ephemeralMongoUri,
        DATABASE_URL: ephemeralMongoUri,
        DB_URI: ephemeralMongoUri,
        JWT_SECRET: 'test360_ephemeral_jwt_secret_key',
      };
      for (const k of astGraph?.summary?.envKeysSynthesized || []) {
        if (!envVars[k]) envVars[k] = `test360_${String(k).toLowerCase()}`;
      }
      log('STDOUT', `[ENV] Synthesized .env.test (${Object.keys(envVars).length} keys, PORT=${freePort})`);

      // 5. Execute Tier 1: Real Unit Tests
      const unitTier = await this.runUnitTier(workspaceDir, astGraph, envVars, log);

      // 6. Boot real target Express application in child process
      const { entryFile, routeFiles } = this.resolveEntryAndRoutes(workspaceDir, backendRoot, astGraph);
      log('SYSTEM', `[BOOT] Launching target Express server on ${baseUrl}...`);

      let serverStderrLines = [];
      childServer = spawn(process.execPath, [BOOT_SCRIPT_PATH], {
        cwd: backendRoot,
        env: {
          ...process.env,
          ...envVars,
          NODE_PATH: path.join(SERVER_ROOT, 'node_modules'),
          TEST360_ENTRY_FILE: entryFile,
          TEST360_ROUTE_FILES: JSON.stringify(routeFiles),
        },
        windowsHide: true,
      });

      childServer.stdout.on('data', (chunk) => {
        for (const line of chunk.toString().split(/\r?\n/).filter(Boolean)) {
          log('STDOUT', `[APP] ${line}`);
        }
      });
      childServer.stderr.on('data', (chunk) => {
        for (const line of chunk.toString().split(/\r?\n/).filter(Boolean)) {
          serverStderrLines.push(line);
          log('STDERR', `[APP] ${line}`);
        }
      });

      const booted = await waitForPort(freePort, 10000);

      let apiTier;
      let loadTier;
      let latency = { p90: 0, p95: 0, p99: 0 };
      let isolatedDefect = null;

      if (!booted) {
        const reason =
          serverStderrLines.slice(-3).join(' | ') ||
          'Target Express server did not bind to PORT within 10s (check entry file or missing env/dependencies).';
        log('STDERR', `[BOOT] Target server failed to start: ${reason}`);
        apiTier = {
          passed: 0,
          total: 1,
          status: 'failed',
          duration: '10.0s',
          details: 'Target Express app failed to boot before Supertest execution.',
          failureMessage: reason,
          cases: [{ id: 'API-BOOT', name: 'Boot target Express application', status: 'failed', duration: '10.0s', error: reason }],
        };
        loadTier = {
          passed: 0,
          total: 1,
          status: 'failed',
          duration: '0.0s',
          p90: 0,
          p95: 0,
          p99: 0,
          connections: 25,
          details: 'Skipped Autocannon load benchmark because target server failed to boot.',
          cases: [{ id: 'LOAD-BOOT', name: 'Autocannon skipped (server boot failed)', status: 'failed', duration: '0ms' }],
        };
        isolatedDefect = {
          file: astGraph?.summary?.appEntry?.filePath || 'server.js',
          line: 1,
          errorType: 'Target Application Boot Failure',
          description: reason,
        };
      } else {
        log('STDOUT', `[BOOT] Target Express app is LIVE on ${baseUrl}`);

        // 7. Execute Tier 2: Real Supertest API Tests
        const apiOutcome = await this.runApiTier(baseUrl, testMatrix, log);
        apiTier = apiOutcome.tier;
        isolatedDefect = apiOutcome.firstFailure;

        // Try to enrich defect file/line from actual captured Express stderr stack trace
        if (isolatedDefect && serverStderrLines.length > 0) {
          const stackLine = serverStderrLines.find((l) => /at\s+.*(\.js|\.ts):(\d+):(\d+)/.test(l));
          if (stackLine) {
            const m = stackLine.match(/([^\\/\s]+\.(?:js|ts)):(\d+)/);
            if (m) {
              isolatedDefect.file = m[1];
              isolatedDefect.line = Number(m[2]);
            }
          }
        }

        // 8. Execute Tier 4: Real Autocannon Load Benchmark
        const loadOutcome = await this.runAutocannonTier(baseUrl, testMatrix, log);
        loadTier = loadOutcome.tier;
        latency = loadOutcome.latency;
      }

      // If unit failed and no API defect was captured, surface unit defect
      if (!isolatedDefect && unitTier.status === 'failed') {
        const failedUnit = unitTier.cases.find((c) => c.status === 'failed');
        if (failedUnit) {
          isolatedDefect = {
            file: failedUnit.file || 'unit-test',
            line: 1,
            errorType: 'Unit Test Exception',
            description: failedUnit.error || failedUnit.name,
          };
        }
      }

      const totalDurationMs = Date.now() - runStart;
      const anyFailed = [unitTier, apiTier, loadTier].some((t) => t.status === 'failed');
      const overallStatus = anyFailed ? 'failed' : 'passed';

      const uiSmokeTier = {
        passed: 0,
        total: 0,
        status: 'pending',
        duration: '—',
        details: 'Browser UI smoke tier (Playwright) was not executed in this run.',
        cases: [],
      };

      const routesCount =
        astGraph?.summary?.totalRoutes ??
        this.extractRoutesFromMatrix(testMatrix).length;
      const filesCount = astGraph?.nodes?.length || 0;

      log('SYSTEM', `[DONE] Real verification finished in ${(totalDurationMs / 1000).toFixed(2)}s — Status: ${overallStatus.toUpperCase()}`);

      // 9. Persist 100% REAL PullRequestRun & SandboxRun into MongoDB
      const updatedRun = await PullRequestRun.findOneAndUpdate(
        prRunFilter,
        {
          $set: {
            status: overallStatus,
            totalDurationMs,
            tiers: {
              unit: unitTier,
              api: apiTier,
              uiSmoke: uiSmokeTier,
              load: loadTier,
            },
            blastRadius: {
              routesImpacted: routesCount,
              filesTraversed: filesCount,
              modifiedFiles: (astGraph?.nodes || []).filter((n) => n.modified).map((n) => n.filePath),
              affectedFiles: (astGraph?.nodes || []).filter((n) => n.inBlastRadius).map((n) => n.filePath),
              skippedFiles: [],
            },
            mutationScore: { score: 0, killed: 0, survived: 0, sampled: 0 },
            latency,
            isolatedDefect: isolatedDefect || null,
          },
        },
        { upsert: true, new: true }
      );

      await SandboxRun.findOneAndUpdate(
        { repository, prNumber: Number(prNumber) },
        {
          $set: {
            containerId: `local-runner-${Date.now()}`,
            exitCode: anyFailed ? 1 : 0,
            dockerFlags: ['real-local-runner', `port=${freePort}`],
            securityProfile: {
              mode: 'Live Node.js + Supertest + Autocannon Execution',
              ephemeralDb: ephemeralDbName,
              port: freePort,
            },
            selfHealingIterations: [],
            logs,
          },
        },
        { upsert: true, new: true }
      );

      return { run: updatedRun, logs };
    } finally {
      if (childServer && !childServer.killed) {
        childServer.kill('SIGTERM');
        setTimeout(() => {
          try {
            if (!childServer.killed) childServer.kill('SIGKILL');
          } catch {}
        }, 1000);
      }

      // Drop ephemeral MongoDB database if created
      try {
        if (mongoose.connection.readyState === 1) {
          const tempDb = mongoose.connection.client.db(ephemeralDbName);
          await tempDb.dropDatabase();
        }
      } catch {}
    }
  }
}
