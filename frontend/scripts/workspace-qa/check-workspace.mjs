// Offline production-build measurements. Fixtures are never live-market evidence.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { routes, locales, widths } from './manifest.mjs';
import { fixtureResponse, standardSession, operatorSession, adminSession, SCENARIOS } from './fixtures.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dist = resolve(root, 'dist');
const args = process.argv.slice(2);
const baseline = args.includes('--baseline');
const screens = args.includes('--screens');
const mode = baseline ? 'baseline' : 'acceptance';
const origin = 'https://aidss-workspace.invalid';
const sessions = { standard: standardSession, operator: operatorSession, admin: adminSession };
const artifacts = resolve(root, 'node_modules/.tmp/workspace-revamp', mode);
mkdirSync(artifacts, { recursive: true });

function option(name) {
  const index = args.indexOf(name);
  return index < 0 ? args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1) : args[index + 1];
}
const routeFilter = option('--route');
const rawLimit = option('--limit');
const limit = rawLimit === undefined ? Infinity : Number(rawLimit);
assert.ok(limit > 0 && (limit === Infinity || Number.isInteger(limit)), '--limit must be a positive integer');
const known = new Set(['--baseline', '--screens', '--route', '--limit']);
for (let index = 0; index < args.length; index++) {
  const arg = args[index];
  assert.ok(known.has(arg.split('=')[0]), 'Unknown argument: ' + arg);
  if (['--route', '--limit'].includes(arg)) {
    assert.ok(args[index + 1] && !args[index + 1].startsWith('--'), arg + ' requires a value');
    index++;
  }
}
const selectedRoutes = routes.filter(route => !routeFilter || route.id.includes(routeFilter) || route.path.includes(routeFilter));
assert.ok(selectedRoutes.length, 'No route matches ' + routeFilter);
assert.equal(routes.length, 39, 'The complete populated inventory contains 39 routes');
assert.equal(new Set(routes.map(route => route.id)).size, routes.length, 'Route ids are unique');
assert.ok(existsSync(resolve(dist, 'index.html')), 'Run npm run build in frontend before this harness');
for (const session of Object.values(sessions)) assert.ok(session, 'All three fixture sessions must exist');
const scenarioNames = Array.isArray(SCENARIOS) ? SCENARIOS.map(value => typeof value === 'string' ? value : value.id ?? value.name) : Object.keys(SCENARIOS);
for (const scenario of ['populated', 'empty', 'partial', 'unavailable', 'failed', 'stale']) assert.ok(scenarioNames.includes(scenario), 'Missing fixture scenario ' + scenario);

const infrastructureErrors = [];
const cases = [];
const allRequests = [];
const browserConsole = [];
let current = null;
let chrome;
let profile;
let sessionId;
let stderr = '';
let nextId = 0;
let wire = '';
let lastRequestAt = Date.now();
let inFlight = 0;
let initScript;
const pending = new Map();
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const pause = milliseconds => new Promise(done => setTimeout(done, milliseconds));

function infra(message) { infrastructureErrors.push({ caseId: current?.id ?? null, message }); }
function send(method, params = {}, target = sessionId) {
  return new Promise((done, fail) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); fail(new Error('Chrome timeout: ' + method + '; ' + stderr.slice(-1200))); }, 15000);
    pending.set(id, { done: value => { clearTimeout(timer); done(value); }, fail: error => { clearTimeout(timer); fail(error); } });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId: target ?? undefined }) + '\0', error => {
      if (error) { pending.get(id)?.fail(error); pending.delete(id); }
    });
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
}
async function fulfill(requestId, status, bytes, headers) {
  await send('Fetch.fulfillRequest', { requestId, responseCode: status, body: bytes.toString('base64'), responseHeaders: Object.entries(headers).map(([name, value]) => ({ name, value: String(value) })) });
}
async function respond({ requestId, request, resourceType }) {
  inFlight++;
  lastRequestAt = Date.now();
  const entry = { caseId: current?.id, method: request.method, url: request.url, type: resourceType };
  allRequests.push(entry);
  try {
    const url = new URL(request.url);
    if (url.origin !== origin) throw new Error('Off-origin request blocked: ' + request.method + ' ' + url.origin + url.pathname);
    entry.path = url.pathname + url.search;
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/trader/v1/')) {
      let body = request.postData;
      try { if (body) body = JSON.parse(body); } catch { /* Keep text bodies for strict fixture matching. */ }
      const fixture = await fixtureResponse({ url, method: request.method, scenario: current?.scenario ?? 'populated', session: sessions[current?.session ?? 'standard'], body });
      if (fixture === undefined) throw new Error('Unexpected API request blocked: ' + request.method + ' ' + entry.path);
      assert.ok(Number.isInteger(fixture.status), 'Fixture status missing for ' + entry.path);
      entry.status = fixture.status;
      entry.source = 'synthetic-fixture';
      return await fulfill(requestId, fixture.status, Buffer.from(typeof fixture.body === 'string' ? fixture.body : JSON.stringify(fixture.body ?? null)), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...fixture.headers });
    }
    if (request.method !== 'GET') throw new Error('Unexpected non-API method: ' + request.method + ' ' + entry.path);
    const pagePaths = new Set([...routes.map(route => route.path.split('?')[0]), '/workspace-qa-unknown']);
    const asset = resourceType === 'Document' || pagePaths.has(url.pathname) ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const file = resolve(dist, asset);
    if (file !== dist && !file.startsWith(dist + sep)) throw new Error('Asset escaped dist: ' + url.pathname);
    const type = mime[extname(file)];
    if (!type || !existsSync(file)) throw new Error('Missing or unexpected asset: ' + url.pathname);
    entry.source = 'production-build';
    entry.status = 200;
    if (extname(file) === '.js') {
      entry.script = '/' + relative(dist, file).split(sep).join('/');
      entry.gzipBytes = gzipSync(readFileSync(file)).length;
    }
    await fulfill(requestId, 200, readFileSync(file), { 'Content-Type': type, 'Cache-Control': 'no-store' });
  } catch (error) {
    entry.blocked = true;
    infra(error.message);
    await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
  } finally { inFlight--; lastRequestAt = Date.now(); }
}
function onMessage(event) {
  if (event.id) {
    const call = pending.get(event.id);
    pending.delete(event.id);
    if (event.error) call?.fail(new Error(event.error.message)); else call?.done(event.result);
  } else if (event.method === 'Fetch.requestPaused') {
    void respond(event.params).catch(error => infra(error.message));
  } else if (event.method === 'Runtime.exceptionThrown') {
    infra(event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text);
  } else if (event.method === 'Network.webSocketCreated') {
    infra('Native WebSocket attempted: ' + event.params.url);
    void send('Page.stopLoading').catch(() => {});
  } else if (event.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(event.params.type)) {
    browserConsole.push({ caseId: current?.id, type: event.params.type, text: event.params.args.map(arg => arg.value ?? arg.description).join(' ') });
  }
}

// Only the expected session socket is simulated, before app scripts execute. No
// native socket constructor is retained, including for unexpected endpoints.
function initializePage(locale) {
  localStorage.clear();
  localStorage.setItem('aidss.locale', locale);
  localStorage.setItem('aidss.token', 'workspace-synthetic-session');
  window.__workspaceSockets = [];
  class FixtureWebSocket extends EventTarget {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    CONNECTING = 0; OPEN = 1; CLOSING = 2; CLOSED = 3;
    readyState = 0; bufferedAmount = 0; extensions = ''; protocol = ''; binaryType = 'blob';
    constructor(value) {
      super();
      const url = new URL(value, location.href);
      const expected = url.protocol === 'wss:' && url.host === location.host && url.pathname === '/api/ws/events' && !url.search;
      window.__workspaceSockets.push({ url: url.origin + url.pathname, expected, synthetic: true });
      if (!expected) throw new Error('Unexpected WebSocket blocked: ' + url.origin + url.pathname);
      this.url = url.href;
      queueMicrotask(() => {
        if (this.readyState !== 0) return;
        this.readyState = 1;
        const event = new Event('open'); this.onopen?.(event); this.dispatchEvent(event);
      });
    }
    send() {
      if (this.readyState !== 1) return;
      queueMicrotask(() => {
        const event = new MessageEvent('message', { data: JSON.stringify({ event: 'ready' }) });
        this.onmessage?.(event); this.dispatchEvent(event);
      });
    }
    close() { this.readyState = 3; }
  }
  Object.defineProperty(window, 'WebSocket', { value: FixtureWebSocket, writable: false, configurable: false });
  // Worker contexts must not bypass the page's Fetch interception boundary.
  for (const key of ['Worker', 'SharedWorker']) if (key in window) Object.defineProperty(window, key, { value: class { constructor() { throw new Error('Unexpected worker blocked: ' + key); } }, writable: false });
  if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('Service worker blocked by offline harness'));
}
async function navigate(route, locale, scenario = 'populated', session = route.session, kind = 'layout') {
  current = { id: [kind, route.id, locale, scenario].join('-'), route: route.path, routeId: route.id, locale, scenario, session, kind };
  if (initScript) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: initScript });
  initScript = (await send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + initializePage.toString() + ')(' + JSON.stringify(locale) + ')' })).identifier;
  const navigation = await send('Page.navigate', { url: origin + route.path });
  if (navigation.errorText) throw new Error('Navigation failed: ' + navigation.errorText);
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    if (infrastructureErrors.length) throw new Error(infrastructureErrors.at(-1).message);
    const ready = await evaluate("document.readyState === 'complete' && Boolean(document.querySelector('main')) && document.querySelector('main').innerText.trim().length > 3");
    if (ready && !inFlight && Date.now() - lastRequestAt > 220) {
      await evaluate('document.fonts.ready');
      await frames();
      return;
    }
    await pause(40);
  }
  throw new Error('Route did not settle with a visible main: ' + route.path);
}
async function frames() { await evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))'); }
async function resize(width) {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
  await frames();
}
async function screenshot(id) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const file = id + '.png';
  writeFileSync(resolve(artifacts, file), Buffer.from(data, 'base64'));
  return file;
}

function measureDocument() {
  const shown = node => { const style = getComputedStyle(node), r = node.getBoundingClientRect(); return style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0 && !node.closest('[inert],[aria-hidden="true"]'); };
  const name = node => (node.getAttribute('aria-label') || node.labels?.[0]?.textContent || node.getAttribute('title') || node.innerText || node.name || node.tagName).trim().replace(/\s+/g, ' ').slice(0, 100);
  const controls = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[tabindex]')].filter(node => shown(node) && node.tabIndex >= 0 && !node.disabled);
  const small = controls.map(node => {
    let r = node.getBoundingClientRect();
    if (node.matches('input[type=checkbox],input[type=radio]')) {
      const label = node.labels?.[0];
      if (label && shown(label)) { const box = label.getBoundingClientRect(); if (box.width >= r.width && box.height >= r.height) r = box; }
    }
    return { name: name(node), tag: node.tagName, width: Math.round(r.width * 100) / 100, height: Math.round(r.height * 100) / 100 };
  }).filter(r => r.width < 43.99 || r.height < 43.99);
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(shown).map(node => ({ level: Number(node.tagName[1]), text: name(node) }));
  const pageText = document.querySelector('main')?.innerText || '';
  return {
    path: location.pathname + location.search, title: document.title, mainCount: document.querySelectorAll('main').length,
    headingCount: headings.length, h1Count: headings.filter(h => h.level === 1).length, headings,
    documentOverflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
    smallControls: small, controlCount: controls.length,
    unlabelledFields: controls.filter(node => node.matches('input,select,textarea') && !node.labels?.length && !node.getAttribute('aria-label') && !node.getAttribute('aria-labelledby') && !node.getAttribute('title')).map(name),
    unnamedButtons: controls.filter(node => node.matches('button,[role=button]') && !name(node).replace(/^(BUTTON|DIV|SPAN)$/, '')).map(name),
    failedImages: [...document.images].filter(node => !node.complete || !node.naturalWidth).map(node => node.getAttribute('src')),
    syntheticSockets: window.__workspaceSockets || [], mainText: pageText.slice(0, 1800),
    hasApplicationError: /Minified React error|Unexpected Application Error|Cannot read properties of|Something went wrong|Terjadi kesalahan tak terduga/.test(pageText),
  };
}
function measureFocus() {
  const visible = node => { const r = node.getBoundingClientRect(), s = getComputedStyle(node); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && !node.closest('[inert],[aria-hidden="true"]'); };
  const nodes = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[tabindex]')].filter(node => visible(node) && node.tabIndex >= 0 && !node.disabled);
  const original = { left: scrollX, top: scrollY };
  const failures = [];
  let tested = 0;
  for (const node of nodes) {
    node.focus({ preventScroll: true });
    if (document.activeElement !== node) continue;
    tested++;
    const style = getComputedStyle(node);
    const outlined = parseFloat(style.outlineWidth) > 0 && style.outlineStyle !== 'none' && !['transparent', 'rgba(0, 0, 0, 0)'].includes(style.outlineColor);
    const shadow = style.boxShadow !== 'none';
    if (!node.matches(':focus-visible') || (!outlined && !shadow)) failures.push({ name: (node.getAttribute('aria-label') || node.innerText || node.name || node.tagName).trim().replace(/\s+/g, ' ').slice(0, 90), focusVisible: node.matches(':focus-visible'), outline: style.outline, boxShadow: style.boxShadow });
  }
  document.activeElement?.blur();
  scrollTo({ ...original, behavior: 'instant' });
  return { tested, failures, method: 'Keyboard modality then programmatic focus of each rendered enabled tabbable; computed outline or box-shadow heuristic, not contrast/occlusion' };
}
async function focusMeasurement() {
  await evaluate('document.activeElement?.blur()');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  return evaluate('(' + measureFocus.toString() + ')()');
}
function defectsFor(result) {
  const defects = [];
  if (result.h1Count !== 1) defects.push({ criterion: 'one-visible-h1', actual: result.h1Count });
  if (result.mainCount !== 1) defects.push({ criterion: 'one-main', actual: result.mainCount });
  if (result.documentOverflow > 0) defects.push({ criterion: 'no-document-overflow', actual: result.documentOverflow });
  if (result.width < 640 && result.smallControls.length) defects.push({ criterion: '44px-phone-targets', actual: result.smallControls.length });
  if (result.unlabelledFields.length) defects.push({ criterion: 'labelled-fields', actual: result.unlabelledFields.length });
  if (result.unnamedButtons.length) defects.push({ criterion: 'named-buttons', actual: result.unnamedButtons.length });
  if (result.focus.failures.length) defects.push({ criterion: 'visible-focus-heuristic', actual: result.focus.failures.length });
  if (result.failedImages.length) defects.push({ criterion: 'images-loaded', actual: result.failedImages.length });
  return defects;
}
async function measure(width) {
  await resize(width);
  await evaluate("scrollTo({top:0,left:0,behavior:'instant'})");
  const result = { ...current, id: current.id + '-' + width, width, ...await evaluate('(' + measureDocument.toString() + ')()') };
  if (result.hasApplicationError) throw new Error('Application error boundary rendered: ' + result.route + '; likely fixture/initialisation gap');
  if (result.syntheticSockets.some(socket => !socket.expected)) throw new Error('Unexpected synthetic WebSocket');
  if (result.kind === 'layout' && result.path !== result.route) throw new Error('Unexpected route redirect ' + result.route + ' -> ' + result.path);
  if (screens) result.screenshot = await screenshot(result.id);
  result.focus = await focusMeasurement();
  const routeRequests = allRequests.filter(entry => entry.caseId === current.id);
  result.scripts = [...new Map(routeRequests.filter(entry => entry.script).map(entry => [entry.script, { path: entry.script, gzipBytes: entry.gzipBytes }])).values()];
  result.scriptGzipBytes = result.scripts.reduce((sum, script) => sum + script.gzipBytes, 0);
  result.requests = routeRequests.map(({ method, path, status, source }) => ({ method, path, status, source }));
  result.console = browserConsole.filter(entry => entry.caseId === current.id);
  if (result.kind === 'layout' && result.console.some(entry => entry.type === 'error')) throw new Error('Unexpected populated-page console error: ' + result.console.map(entry => entry.text).join('; '));
  result.defects = defectsFor(result);
  cases.push(result);
  writeReport();
}
function writeReport(fatal) {
  const layout = cases.filter(result => result.kind === 'layout');
  const additional = cases.filter(result => result.kind !== 'layout');
  const defects = cases.flatMap(result => result.defects.map(defect => ({ caseId: result.id, route: result.route, ...defect })));
  const full = !routeFilter && limit === Infinity;
  const report = {
    mode, status: fatal || infrastructureErrors.length ? 'infrastructure-failed' : baseline ? 'baseline-observations-only' : defects.length ? 'acceptance-failed' : 'acceptance-passed',
    synthetic: true, generatedAt: new Date().toISOString(), artifactDirectory: artifacts,
    inventory: { routes: routes.length, locales, widths, fullLayoutCases: routes.length * locales.length * widths.length },
    filters: { route: routeFilter ?? null, limit: limit === Infinity ? null : limit },
    expectedSelectedLayoutCases: Math.min(selectedRoutes.length * locales.length * widths.length, limit),
    measuredLayoutCases: layout.length, additionalStateAndDeniedCases: additional.length, fullLayoutMatrixMeasured: full && layout.length === 390,
    acceptanceClaim: !baseline && !fatal && !infrastructureErrors.length && !defects.length && full && layout.length === 390,
    defectCount: defects.length, defects, infrastructureErrors, fatal: fatal?.message ?? null,
    limits: [
      'Synthetic fixture responses and a local expected session socket only; no backend, exchange, real credentials, funded action or real-time connection.',
      'Layout matrix resizes the same settled route at five widths; cold direct navigation repeats for each route and locale.',
      'Screenshots capture the viewport at scroll top. Measurements include rendered offscreen controls but do not open every menu, dialog, tab or form.',
      'Focus checks keyboard modality, :focus-visible and outline/box-shadow styles. They do not prove contrast, sticky occlusion, focus traps or focus return.',
      '44px measurement uses the rendered clickable label when it contains a checkbox or radio. No proximity exception is inferred.',
      'Per-route gzip totals deduplicate JavaScript requested after cold navigation. No workspace ceiling is invented; the separate public harness owns the 175550-byte initial ceiling.',
      'State smoke cases cover ten representative routes at 390px in Indonesian. They record output and HTTP status, not every component state.',
      'Colour contrast, 200% browser zoom, reduced motion, reconnect semantics, mutation correctness and financial/safety invariants need dedicated tests and manual review.',
    ], cases, requests: allRequests, console: browserConsole,
  };
  writeFileSync(resolve(artifacts, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}

try {
  profile = mkdtempSync(resolve(root, 'node_modules/.tmp/workspace-browser-'));
  const executable = process.env.CHROME_PATH ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'chromium');
  chrome = spawn(executable, ['--headless', '--remote-debugging-pipe', '--disable-background-networking', '--disable-component-update', '--disable-extensions', '--disable-default-apps', '--no-first-run', '--disable-sync', '--no-default-browser-check', '--host-resolver-rules=MAP * ~NOTFOUND', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  chrome.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  chrome.on('error', error => { stderr += error.message; for (const call of pending.values()) call.fail(error); pending.clear(); });
  chrome.on('exit', (code, signal) => { for (const call of pending.values()) call.fail(new Error('Chrome exited ' + (code ?? signal) + ': ' + stderr.slice(-1200))); pending.clear(); });
  chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
    const messages = (wire + chunk).split('\0'); wire = messages.pop();
    for (const message of messages) { try { onMessage(JSON.parse(message)); } catch (error) { infra('Invalid CDP message: ' + error.message); } }
  });
  const target = await send('Target.createTarget', { url: 'about:blank' }, null);
  sessionId = (await send('Target.attachToTarget', { targetId: target.targetId, flatten: true }, null)).sessionId;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.setBypassServiceWorker', { bypass: true });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await resize(390);
  matrix: for (const route of selectedRoutes) {
    for (const locale of locales) {
      await navigate(route, locale);
      for (const width of widths) {
        if (cases.filter(result => result.kind === 'layout').length >= limit) break matrix;
        await measure(width);
      }
    }
  }
  // Development filters omit the additional smoke matrix and disclose exact counts.
  if (!routeFilter && limit === Infinity) {
    const representatives = ['watchlist', 'picks', 'asset-overview', 'portfolio', 'monitoring', 'agenda', 'chat', 'profile', 'admin-overview', 'trader'];
    for (const scenario of ['empty', 'partial', 'unavailable', 'failed', 'stale']) {
      for (const id of representatives) {
        const route = routes.find(route => route.id === id);
        await navigate(route, 'id', scenario, route.session, 'state');
        await measure(390);
      }
    }
    for (const path of ['/admin', '/trader', '/trader/approvals']) {
      await navigate({ id: 'denied-' + path.replace(/[^a-z]+/g, '-'), path, session: 'standard' }, 'id', 'populated', 'standard', 'denied');
      await measure(390);
    }
    await navigate({ id: 'unknown', path: '/workspace-qa-unknown', session: 'standard' }, 'id', 'populated', 'standard', 'unknown');
    await measure(390);
  }
  if (infrastructureErrors.length) throw new Error('Offline infrastructure/fixture errors were recorded');
  const report = writeReport();
  console.log(JSON.stringify({ mode, status: report.status, measuredLayoutCases: report.measuredLayoutCases, fullLayoutCases: 390, additionalStateAndDeniedCases: report.additionalStateAndDeniedCases, defectCount: report.defectCount, acceptanceClaim: report.acceptanceClaim, report: resolve(artifacts, 'report.json') }, null, 2));
  if (!baseline && report.defectCount) process.exitCode = 1;
} catch (error) {
  const report = writeReport(error);
  console.error(JSON.stringify({ status: report.status, error: error.message, measuredLayoutCases: report.measuredLayoutCases, infrastructureErrors, report: resolve(artifacts, 'report.json') }, null, 2));
  if (chrome && sessionId) await screenshot('infrastructure-failure').catch(() => {});
  process.exitCode = 1;
} finally {
  if (chrome && chrome.exitCode === null && chrome.signalCode === null) {
    await Promise.race([send('Browser.close', {}, null).catch(() => {}), pause(2000)]);
    const deadline = Date.now() + 4000;
    while (chrome.exitCode === null && chrome.signalCode === null && Date.now() < deadline) await pause(50);
    if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill();
  }
  for (const call of pending.values()) call.fail(new Error('Browser closed'));
  pending.clear();
  if (profile) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
    catch (error) { console.error('Could not remove temporary Chrome profile: ' + error.message); process.exitCode = 1; }
  }
}
