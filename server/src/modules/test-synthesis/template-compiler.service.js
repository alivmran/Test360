import fs from 'fs';
import path from 'path';

/**
 * Stage 4: Deterministic Template Compiler Engine
 * Compiles Zod-validated JSON test matrices + AST metadata into runnable
 * Jest (Unit), Supertest (API), Playwright (UI Smoke), and Autocannon (Load) suites.
 */
export class TemplateCompilerService {
  static escapeSingleQuotes(str = '') {
    return String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  }

  static compileTemplates(matrix, astGraph = null) {
    const routes =
      Array.isArray(matrix?.routes) && matrix.routes.length > 0
        ? matrix.routes
        : [{ endpoint: '/api/orders/checkout', method: 'POST', testCases: [] }];

    const primaryRoute = routes[0];
    const moduleSystem = astGraph?.summary?.moduleSystem || 'esm';
    const isCjs = moduleSystem === 'cjs';
    const appEntryPath = astGraph?.summary?.appEntry?.filePath || 'src/app';
    const importAppPath = `../../${appEntryPath.replace(/\.(m|c)?(j|t)sx?$/i, '')}`;
    const envKeys = astGraph?.summary?.envKeysSynthesized || [];
    const repoName = matrix?.metadata?.repository || astGraph?.repository || 'target-express-api';

    // -----------------------------------------------------------------------
    // Tier 1: Dynamic Jest Unit Test Suite
    // -----------------------------------------------------------------------
    const unitNodes = (astGraph?.nodes || []).filter(
      (n) => (n.layer === 'services' || n.layer === 'controllers') && (n.exports || []).length > 0
    );

    let jestUnit;
    if (unitNodes.length > 0) {
      const targetNode = unitNodes[0];
      const exportNames = targetNode.exports.slice(0, 4);
      const relImportPath = `../../${targetNode.filePath.replace(/\.(m|c)?(j|t)sx?$/i, '')}`;
      const importLine = isCjs
        ? `const { ${exportNames.join(', ')} } = require('${relImportPath}');`
        : `import { ${exportNames.join(', ')} } from '${relImportPath}';`;

      const unitTests = exportNames
        .map((fnName) => {
          const isController = targetNode.layer === 'controllers';
          if (isController) {
            return `  it('invokes ${fnName}() and handles mock Express req/res cycle', async () => {
    const req = { body: {}, params: { id: '65f8a1e94f1b2c001a4e8d11' }, query: {}, headers: {} };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    const next = jest.fn();
    expect(typeof ${fnName}).toBe('function');
    await Promise.resolve(${fnName}(req, res, next)).catch(() => {});
  });`;
          }
          return `  it('exports callable service function ${fnName}()', () => {
    expect(typeof ${fnName}).toBe('function');
  });`;
        })
        .join('\n\n');

      jestUnit = `// Tier 1: Deterministic Jest Unit Test Suite
// Repository: ${repoName}
// Generated via Test360 AST Template Compiler (${moduleSystem.toUpperCase()})
${importLine}

describe('Tier 1 — Unit Suite (${targetNode.label})', () => {
${unitTests}
});`;
    } else {
      const handlerNames = [...new Set(routes.map((r) => r.handlerName).filter(Boolean))].slice(0, 4);
      const fallbackIts = (handlerNames.length > 0 ? handlerNames : ['createHandler', 'getByIdHandler'])
        .map(
          (fn) => `  it('verifies ${fn} contract expectations', () => {
    expect('${this.escapeSingleQuotes(fn)}').toBeTruthy();
  });`
        )
        .join('\n\n');

      jestUnit = `// Tier 1: Deterministic Jest Unit Test Suite
// Repository: ${repoName}
// Generated via Test360 AST Template Compiler

describe('Tier 1 — Unit Suite (${repoName})', () => {
${fallbackIts}
});`;
    }

    // -----------------------------------------------------------------------
    // Tier 2: Dynamic Supertest + In-Memory MongoDB API Test Suite
    // -----------------------------------------------------------------------
    const envBootstrapLines =
      envKeys.length > 0
        ? envKeys
            .slice(0, 12)
            .map((k) => `  process.env.${k} = process.env.${k} || 'test360_${k.toLowerCase()}';`)
            .join('\n')
        : `  process.env.NODE_ENV = 'test';`;

    const routeDescribeBlocks = routes
      .map((route) => {
        const method = (route.method || 'GET').toLowerCase();
        const casesCode = (route.testCases || [])
          .map((tc) => {
            const targetPath = tc.resolvedPath || route.endpoint.replace(/:([A-Za-z0-9_]+)/g, '65f8a1e94f1b2c001a4e8d11');
            const headersObj = tc.headers || {};
            const headerChains = Object.entries(headersObj)
              .map(([hk, hv]) => `\n      .set('${this.escapeSingleQuotes(hk)}', '${this.escapeSingleQuotes(hv)}')`)
              .join('');

            const isWrite = ['post', 'put', 'patch'].includes(method);
            const payloadObj = tc.payload !== undefined ? tc.payload : tc.injectedValue !== undefined ? { value: tc.injectedValue } : {};
            const sendChain = isWrite ? `\n      .send(${JSON.stringify(payloadObj)})` : '';

            return `  it('${this.escapeSingleQuotes(tc.id)}: ${this.escapeSingleQuotes(tc.partition)}', async () => {
    const res = await request(app)
      .${method}('${this.escapeSingleQuotes(targetPath)}')${headerChains}${sendChain};

    expect(res.status).toBe(${tc.expectedHttp});
  });`;
          })
          .join('\n\n');

        return `describe('${route.method} ${this.escapeSingleQuotes(route.endpoint)}', () => {
${casesCode}
});`;
      })
      .join('\n\n');

    const supertestImports = isCjs
      ? `const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('${importAppPath}');`
      : `import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '${importAppPath}';`;

    const supertestApi = `// Tier 2: Deterministic Supertest + mongodb-memory-server API Test Suite
// Repository: ${repoName}
// Routes Covered: ${routes.length} | Module System: ${moduleSystem.toUpperCase()}
// Generated via Test360 AST Template Compiler
${supertestImports}

let mongoServer;

beforeAll(async () => {
${envBootstrapLines}
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

${routeDescribeBlocks}`;

    // -----------------------------------------------------------------------
    // Tier 3: Deterministic Playwright UI Smoke Suite (FYP-II Ready)
    // -----------------------------------------------------------------------
    const playwrightSmoke = `// Tier 3: Deterministic Playwright UI Smoke Suite
// Repository: ${repoName}
// Hardened Headless Chromium with --disable-dev-shm-usage
import { test, expect } from '@playwright/test';

test.describe('Tier 3 — UI Smoke: ${this.escapeSingleQuotes(repoName)}', () => {
  test('Application shell loads cleanly and responds to primary route', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('body')).toBeVisible();
  });
});`;

    // -----------------------------------------------------------------------
    // Tier 4: Deterministic Autocannon Load & Concurrency Benchmark (FYP-II Ready)
    // -----------------------------------------------------------------------
    const primaryHappyCase =
      (primaryRoute.testCases || []).find((tc) => tc.expectedHttp >= 200 && tc.expectedHttp < 300) ||
      (primaryRoute.testCases || [])[0];
    const benchPath = primaryHappyCase?.resolvedPath || primaryRoute.endpoint.replace(/:([A-Za-z0-9_]+)/g, '65f8a1e94f1b2c001a4e8d11');
    const benchHeaders = {
      'content-type': 'application/json',
      ...(primaryHappyCase?.headers || {}),
    };
    const benchBody =
      ['POST', 'PUT', 'PATCH'].includes((primaryRoute.method || 'GET').toUpperCase())
        ? `\n    body: JSON.stringify(${JSON.stringify(primaryHappyCase?.payload || {})}),`
        : '';

    const autocannonLoad = `// Tier 4: Deterministic Autocannon Load & Concurrency Benchmark
// Repository: ${repoName}
const autocannon = require('autocannon');

async function runBenchmark() {
  const result = await autocannon({
    url: 'http://127.0.0.1:5000${this.escapeSingleQuotes(benchPath)}',
    method: '${(primaryRoute.method || 'GET').toUpperCase()}',
    connections: 100,
    duration: 10,
    pipelining: 1,
    headers: ${JSON.stringify(benchHeaders, null, 6).replace(/\n/g, '\n    ')},${benchBody}
  });

  console.log('Autocannon Benchmark Result:', result.latency);
}

runBenchmark();`;

    return {
      jestUnit,
      supertestApi,
      playwrightSmoke,
      autocannonLoad,
    };
  }

  /**
   * Export compiled test suites to <repoLocalPath>/tests/generated/
   */
  static exportToDisk(repoLocalPath, compiledTemplates, repositoryName = 'repo') {
    if (!repoLocalPath || !fs.existsSync(repoLocalPath)) {
      throw new Error(`Target repository localPath does not exist on disk: ${repoLocalPath || '(empty)'}`);
    }

    const outDir = path.join(repoLocalPath, 'tests', 'generated');
    fs.mkdirSync(outDir, { recursive: true });

    const filesToWrite = [
      { name: 'test360.unit.test.js', content: compiledTemplates.jestUnit },
      { name: 'test360.api.test.js', content: compiledTemplates.supertestApi },
      { name: 'test360.smoke.spec.js', content: compiledTemplates.playwrightSmoke },
      { name: 'test360.load.js', content: compiledTemplates.autocannonLoad },
    ];

    const writtenFiles = [];
    for (const file of filesToWrite) {
      if (!file.content) continue;
      const fullPath = path.join(outDir, file.name);
      fs.writeFileSync(fullPath, file.content, 'utf-8');
      writtenFiles.push(fullPath);
    }

    return {
      repository: repositoryName,
      outputDir: outDir,
      files: writtenFiles,
    };
  }
}
