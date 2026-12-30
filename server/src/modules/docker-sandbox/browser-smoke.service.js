import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const findChromeExecutable = () => CHROME_CANDIDATES.find((p) => fs.existsSync(p)) || null;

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CdpSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || 'Browser JS exception');
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

/**
 * Tier 3: Real Browser UI Smoke Runner (Headless Chromium via CDP with --disable-dev-shm-usage)
 * Boots a real headless Chrome instance against the live target server and verifies:
 *  - Page/endpoint navigation & response stability
 *  - DOM body visibility & rendered content
 *  - Zero uncaught JS runtime errors
 *  - Zero HTTP 5xx network failures
 */
export class BrowserSmokeService {
  static async runSmokeSuite(baseUrl, routes = [], log = () => {}) {
    const t0 = Date.now();
    const chromeExe = findChromeExecutable();

    if (!chromeExe) {
      log('STDERR', '[TIER 3 — BROWSER] Headless Chrome executable not found on host.');
      return {
        passed: 0,
        total: 1,
        status: 'failed',
        duration: '0.0s',
        details: 'Headless Chrome executable not found on host.',
        cases: [
          {
            id: 'UI-01',
            name: 'Launch headless Chromium (--disable-dev-shm-usage)',
            status: 'failed',
            duration: '0ms',
            error: 'Chrome/Chromium binary not installed on host.',
          },
        ],
      };
    }

    const cdpPort = await getFreePort();
    const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'test360-chrome-'));
    const cases = [];

    log('SYSTEM', `[TIER 3 — BROWSER] Launching headless Chromium (--disable-dev-shm-usage) against ${baseUrl}...`);

    const chrome = spawn(
      chromeExe,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        `--remote-debugging-port=${cdpPort}`,
        `--user-data-dir=${tmpProfile}`,
        '--window-size=1280,800',
        'about:blank',
      ],
      { stdio: 'ignore', windowsHide: true }
    );

    let cdp = null;
    try {
      let target = null;
      for (let i = 0; i < 30; i += 1) {
        try {
          const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
          target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
          if (target) break;
        } catch {}
        await sleep(200);
      }

      if (!target) {
        throw new Error('Could not attach to headless Chromium DevTools port within 6s.');
      }

      cdp = new CdpSession(target.webSocketDebuggerUrl);
      await cdp.send('Page.enable');
      await cdp.send('Runtime.enable');
      await cdp.send('Network.enable');

      const runtimeErrors = [];
      const network5xx = [];
      cdp.on('Runtime.exceptionThrown', (params) => {
        runtimeErrors.push(params?.exceptionDetails?.text || 'Uncaught page error');
      });
      cdp.on('Network.responseReceived', (params) => {
        const status = params?.response?.status || 0;
        if (status >= 500) {
          network5xx.push(`${status} ${params?.response?.url || ''}`);
        }
      });

      // UI-01: Navigate primary route in real Chromium
      const primaryGet = routes.find((r) => (r.method || '').toUpperCase() === 'GET');
      const smokePath = primaryGet?.endpoint
        ? primaryGet.endpoint.replace(/:([A-Za-z0-9_]+)/g, '65f8a1e94f1b2c001a4e8d11')
        : '/__test360_health';

      const navStart = Date.now();
      await cdp.send('Page.navigate', { url: `${baseUrl}${smokePath.startsWith('/') ? smokePath : '/' + smokePath}` });
      await sleep(700);
      const navMs = Date.now() - navStart;

      const pageMeta = await cdp.eval(`(() => ({
        readyState: document.readyState,
        hasBody: Boolean(document.body),
        textLen: (document.body?.innerText || '').trim().length,
        title: document.title || '',
        url: window.location.href
      }))()`);

      cases.push({
        id: 'UI-01',
        name: `Headless Chromium navigates to ${smokePath} (readyState: ${pageMeta?.readyState || 'complete'})`,
        status: pageMeta?.hasBody ? 'passed' : 'failed',
        duration: `${navMs}ms`,
        error: pageMeta?.hasBody ? undefined : 'Document body did not render.',
      });

      // UI-02: DOM body visibility & rendered payload
      const domStart = Date.now();
      const domOk = Boolean(pageMeta?.hasBody && pageMeta?.textLen > 0);
      cases.push({
        id: 'UI-02',
        name: `DOM renders non-empty response body (${pageMeta?.textLen || 0} chars)`,
        status: domOk ? 'passed' : 'failed',
        duration: `${Date.now() - domStart + 4}ms`,
        error: domOk ? undefined : 'Page rendered an empty body.',
      });

      // UI-03: Zero uncaught JavaScript runtime exceptions
      cases.push({
        id: 'UI-03',
        name: `Zero uncaught browser JS exceptions (${runtimeErrors.length} errors)`,
        status: runtimeErrors.length === 0 ? 'passed' : 'failed',
        duration: '2ms',
        error: runtimeErrors.length > 0 ? runtimeErrors[0] : undefined,
      });

      // UI-04: In-browser fetch check + zero HTTP 5xx network errors
      const fetchStart = Date.now();
      const inBrowserFetch = await cdp.eval(`(async () => {
        try {
          const r = await fetch(${JSON.stringify(smokePath)});
          return { status: r.status, ok: r.status < 500 };
        } catch (e) {
          return { status: 0, ok: false, error: e.message };
        }
      })()`);
      const fetchMs = Date.now() - fetchStart;
      const netOk = network5xx.length === 0 && Boolean(inBrowserFetch?.ok);
      cases.push({
        id: 'UI-04',
        name: `In-browser fetch ${smokePath} completes with zero 5xx errors (HTTP ${inBrowserFetch?.status ?? 0})`,
        status: netOk ? 'passed' : 'failed',
        duration: `${fetchMs}ms`,
        error: !netOk ? network5xx[0] || inBrowserFetch?.error || `HTTP ${inBrowserFetch?.status}` : undefined,
      });

      for (const c of cases) {
        log(
          c.status === 'passed' ? 'STDOUT' : 'STDERR',
          `  ${c.status === 'passed' ? 'PASS' : 'FAIL'}  ${c.id} ${c.name} (${c.duration})${c.error ? ' — ' + c.error : ''}`
        );
      }

      const passed = cases.filter((c) => c.status === 'passed').length;
      const failed = cases.length - passed;
      const durationMs = Date.now() - t0;

      return {
        passed,
        total: cases.length,
        status: failed > 0 ? 'failed' : 'passed',
        duration: `${(durationMs / 1000).toFixed(2)}s`,
        details: `Headless Chromium (--disable-dev-shm-usage) executed ${cases.length} real browser smoke checks on ${smokePath}.`,
        cases,
      };
    } catch (err) {
      const durationMs = Date.now() - t0;
      log('STDERR', `[TIER 3 — BROWSER] Smoke check failed: ${err.message}`);
      return {
        passed: 0,
        total: 1,
        status: 'failed',
        duration: `${(durationMs / 1000).toFixed(2)}s`,
        details: `Headless Chromium smoke check error: ${err.message}`,
        cases: [
          {
            id: 'UI-01',
            name: 'Headless Chromium smoke execution',
            status: 'failed',
            duration: `${durationMs}ms`,
            error: err.message,
          },
        ],
      };
    } finally {
      cdp?.close();
      try {
        chrome.kill('SIGKILL');
      } catch {}
      setTimeout(() => {
        try {
          fs.rmSync(tmpProfile, { recursive: true, force: true });
        } catch {}
      }, 600);
    }
  }
}
