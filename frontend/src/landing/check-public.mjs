// Offline production-build QA. Every browser request is answered from dist or a fixture.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { JSDOM } from "jsdom";

const html = readFileSync("dist/index.html", "utf8");
const initial = new JSDOM(html).window.document;
const baseline = process.argv.includes("--baseline");
const screens = process.argv.includes("--screens") || baseline;
const scenes = process.argv.includes("--scenes");
const brandAssets = process.argv.includes("--brand-assets");
const artifacts = resolve("node_modules/.tmp/public-revamp");
mkdirSync(artifacts, { recursive: true });
assert.equal(initial.querySelector('meta[name="robots"]').content, "noindex");
assert.equal(initial.querySelectorAll("h1").length, 1);
assert.ok(initial.querySelector("header") && initial.querySelector("main") && initial.querySelector("footer"));
assert.doesNotMatch(html, /__LANDING_|__APP_NAME__/);
assert.equal(initial.querySelector('link[rel="icon"]').getAttribute("href"), "/branding/favicon.svg");
assert.equal(initial.querySelector('link[rel="manifest"]').getAttribute("href"), "/manifest.webmanifest");
if (!brandAssets) {
  const manifest = JSON.parse(readFileSync("dist/manifest.webmanifest", "utf8"));
  for (const icon of manifest.icons) {
    const bytes = readFileSync(`dist${icon.src}`);
    assert.equal(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`, icon.sizes);
  }
  const cover = readFileSync("dist/landing-preview.png");
  assert.equal(cover.readUInt32BE(16), 1200);
  assert.equal(cover.readUInt32BE(20), 630);
}

const executable = process.env.CHROME_PATH ?? (process.platform === "win32"
  ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "chromium");
const profile = mkdtempSync(resolve("node_modules/.tmp/public-browser-"));
const chrome = spawn(executable, [
  "--headless", "--remote-debugging-pipe", "--disable-background-networking",
  "--disable-component-update", "--disable-extensions", "--disable-default-apps",
  "--no-first-run", "--disable-sync", "--no-default-browser-check",
  "--host-resolver-rules=MAP * ~NOTFOUND", `--user-data-dir=${profile}`, "about:blank",
], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
let browserStderr = "";
chrome.stderr.setEncoding("utf8").on("data", (chunk) => { browserStderr += chunk; });
chrome.on("error", (error) => { browserStderr += error.message; });

const pending = new Map();
const errors = [];
const requests = [];
const loadedScripts = new Set();
const origin = "https://aidss-public.invalid";
const mime = { ".html": "text/html", ".svg": "image/svg+xml", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2", ".png": "image/png", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
let id = 0;
let sessionId;
let locale = "id";
let registration = "open";
let signedIn = false;
let pageLoaded;
let measuredInitialScripts;
let pdfBytes;

function send(method, params = {}, session = sessionId) {
  return new Promise((done, fail) => {
    const requestId = ++id;
    const timeout = setTimeout(() => { pending.delete(requestId); fail(new Error(`Chrome timeout: ${method}. ${browserStderr}`)); }, 15000);
    pending.set(requestId, { done(value) { clearTimeout(timeout); done(value); }, fail(error) { clearTimeout(timeout); fail(error); } });
    chrome.stdio[3].write(JSON.stringify({ id: requestId, method, params, sessionId: session ?? undefined }) + "\0");
  });
}

async function respond({ requestId, request }) {
  const url = new URL(request.url);
  requests.push({ method: request.method, path: url.pathname });
  if (url.origin !== origin) {
    errors.push(`External request: ${url.origin}`);
    return send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  }
  let fixture;
  let responseCode = 200;
  if (signedIn && url.pathname === "/api/auth/me") {
    fixture = { id: "brand-fixture", email: "fixture@example.test", full_name: "Brand fixture", role: "viewer", is_active: true };
  } else if (signedIn && ["/api/watchlist", "/api/watchlist/categories"].includes(url.pathname)) {
    fixture = [];
  } else if (signedIn && url.pathname === "/api/notifications/unread-count") {
    fixture = { unread: 0 };
  } else if (url.pathname === "/api/auth/registration-status") {
    responseCode = registration === "unavailable" ? 503 : 200;
    fixture = responseCode === 503 ? { detail: "Fixture unavailable" } : { registration_open: registration === "open" };
  } else if (url.pathname === "/api/auth/login" && request.method === "POST") {
    responseCode = 401;
    fixture = { detail: "Fixture: invalid credentials" };
  } else if (url.pathname.startsWith("/api/")) {
    errors.push(`Unexpected API request: ${request.method} ${url.pathname}`);
    return send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  }
  const filePath = ["/", "/login", "/register", "/portfolio", "/watchlist"].includes(url.pathname) ? "/index.html" : url.pathname;
  const type = fixture ? "application/json" : mime[extname(filePath)];
  if (!type || filePath.includes("..") || (!fixture && !existsSync(`dist${filePath}`))) {
    errors.push(`Unknown asset: ${filePath}`);
    return send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  }
  if (type === "text/javascript") loadedScripts.add(filePath);
  const body = fixture ? Buffer.from(JSON.stringify(fixture)) : readFileSync(`dist${filePath}`);
  return send("Fetch.fulfillRequest", { requestId, responseCode, body: body.toString("base64"), responseHeaders: [{ name: "Content-Type", value: type }] });
}

let buffer = "";
chrome.stdio[4].setEncoding("utf8").on("data", (chunk) => {
  const messages = (buffer + chunk).split("\0");
  buffer = messages.pop();
  for (const message of messages) {
    const event = JSON.parse(message);
    if (event.id) {
      const call = pending.get(event.id);
      pending.delete(event.id);
      if (event.error) call?.fail(new Error(event.error.message));
      else call?.done(event.result);
    } else if (event.method === "Fetch.requestPaused") {
      void respond(event.params).catch(error => errors.push(error.message));
    } else if (event.method === "Page.loadEventFired") pageLoaded?.();
    else if (event.method === "Runtime.exceptionThrown") errors.push(event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text);
    else if (event.method === "Runtime.consoleAPICalled" && event.params.type === "error") errors.push(event.params.args.map(arg => arg.value ?? arg.description).join(" "));
  }
});

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
}

async function waitFor(expression) {
  return evaluate(`new Promise((done, fail) => {
    const timeout = setTimeout(() => { clearInterval(poll); fail(new Error('Page condition failed: ' + ${JSON.stringify(expression)})); }, 7000);
    const poll = setInterval(() => { if (${expression}) { clearTimeout(timeout); clearInterval(poll); done(true); } }, 30);
  })`);
}

async function navigate(path, selector = "h1") {
  const loaded = new Promise(done => { pageLoaded = done; });
  await send("Page.navigate", { url: origin + path });
  await loaded;
  await waitFor(`document.querySelector(${JSON.stringify(selector)})`);
  await evaluate("document.fonts.ready");
  await evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))");
}

async function resize(width, height = 1000) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
}

async function click(selector) {
  const point = await evaluate(`(async () => { const node = document.querySelector(${JSON.stringify(selector)}); if (!node) throw new Error('Missing control: ' + ${JSON.stringify(selector)}); node.scrollIntoView({block:'center',behavior:'instant'}); await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); await Promise.all((node.closest('[data-reveal]')?.getAnimations() ?? []).map(animation => animation.finished.catch(() => {}))); const box = node.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
}

async function key(key, windowsVirtualKeyCode) {
  await send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode, text: key === "Enter" ? String.fromCharCode(13) : undefined });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode });
}

async function screenshot(name) {
  await evaluate("Promise.all(document.getAnimations().filter(animation => animation.effect?.getTiming().iterations !== Infinity).map(animation => animation.finished.catch(() => {})))");
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(resolve(artifacts, name + ".png"), Buffer.from(data, "base64"));
}

async function layoutCheck(path, width) {
  const result = await evaluate(`(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    headings: document.querySelectorAll('h1').length,
    unlabeled: [...document.querySelectorAll('input')].filter(input => !input.labels?.length && !input.getAttribute('aria-label')).length,
    brokenAnchors: [...document.querySelectorAll('a[href^="#"]')].filter(link => !document.getElementById(link.hash.slice(1))).map(link => link.hash),
    emptyButtons: [...document.querySelectorAll('button')].filter(button => !button.textContent.trim() && !button.getAttribute('aria-label')).length,
    brokenImages: [...document.images].filter(image => !image.complete || !image.naturalWidth).map(image => image.src),
  }))()`);
  assert.ok(result.overflow <= 0, `${locale} ${path} ${width}px overflow ${result.overflow}px`);
  assert.equal(result.headings, 1, `${path}: one h1`);
  assert.equal(result.unlabeled, 0, `${path}: labelled fields`);
  assert.equal(result.emptyButtons, 0, `${path}: named buttons`);
  assert.deepEqual(result.brokenAnchors, [], `${path}: valid anchors`);
  assert.deepEqual(result.brokenImages, [], `${path}: brand and other images loaded`);
}

async function checkFocus(selector, color) {
  await key("Tab", 9);
  const actual = await evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); node.focus(); return { visible: node.matches(':focus-visible'), color: getComputedStyle(node).outlineColor }; })()`);
  assert.equal(actual.visible, true, `${selector}: keyboard focus is visible`);
  assert.equal(actual.color, color, `${selector}: focus follows the surface`);
}

async function renderBrandAssets() {
  const fonts = [["Newsreader", "newsreader-display.woff2"], ["Inter", "inter-latin.woff2"], ["IBM Plex Mono", "ibm-plex-mono-latin-400-normal.woff2"]]
    .map(([family, file]) => `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${readFileSync(`public/fonts/${file}`).toString('base64')})}`).join("");
  mkdirSync("src/assets", { recursive: true });
  for (const [master, width, height, output] of [
    ["social-cover.svg", 1200, 630, "public/landing-preview.png"],
    ["app-icon.svg", 180, 180, "public/branding/apple-touch-icon.png"],
    ["app-icon.svg", 192, 192, "public/branding/app-icon-192.png"],
    ["app-icon.svg", 512, 512, "public/branding/app-icon-512.png"],
    ["app-maskable.svg", 512, 512, "public/branding/app-maskable-512.png"],
    ["logo-horizontal.svg", 560, 160, "src/assets/brand-report.png"],
  ]) {
    await resize(width, height);
    const svg = readFileSync(`public/branding/${master}`, "utf8").replace("SOCIAL COVER / 1200 X 630", "aidss.zedth.my.id");
    const { frameTree } = await send("Page.getFrameTree");
    await send("Page.setDocumentContent", { frameId: frameTree.frame.id, html: `<!doctype html><html><head><style>${fonts}html,body{margin:0;width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style></head><body>${svg}</body></html>` });
    await evaluate("document.fonts.ready");
    await evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))");
    const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(output, Buffer.from(data, "base64"));
  }
  console.log("Rendered six Decision Lens PNG assets from local SVG masters and self-hosted fonts");
}

try {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" }, null);
  ({ sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }, null));
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  const bootstrap = await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.clear();localStorage.setItem('aidss.locale','id');" });
  await resize(1440);
  await navigate("/", '.lp[data-checking="false"]');
  measuredInitialScripts = [...loadedScripts];
  if (brandAssets) {
    await renderBrandAssets();
  } else if (baseline) {
    await screenshot("before-landing-1440");
    await resize(390);
    await screenshot("before-landing-390");
    console.log("Baseline landing screenshots:", artifacts);
  } else {
    assert.doesNotMatch(await evaluate("document.querySelector('main').innerText"), /Indodax|crypto|kripto|Trader/);
    for (const language of ["id", "en"]) {
      locale = language;
      await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: bootstrap.identifier }).catch(() => {});
      const languageInit = await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.clear();localStorage.setItem('aidss.locale',${JSON.stringify(locale)});` });
      for (const path of ["/", "/login", "/register"]) {
        await navigate(path, path === "/" ? '.lp[data-checking="false"]' : "form");
        for (const width of [360, 390, 430, 768, 1366, 1440, 1920]) {
          await resize(width);
          await layoutCheck(path, width);
          if (screens && locale === "id" && [390, 1440].includes(width)) await screenshot(`${path.slice(1) || "landing"}-${locale}-${width}`);
        }
        if (scenes && path === "/" && locale === "id") {
          for (const width of [390, 1440]) {
            await resize(width);
            for (const section of ["research", "workflow", "intelligence", "portfolio", "evidence", "limits", "closing"]) {
              await evaluate(`document.querySelector(${JSON.stringify(section === "closing" ? ".lp-closing" : `#${section}`)}).scrollIntoView({block:'start',behavior:'instant'})`);
              await evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))");
              await screenshot(`${section}-${locale}-${width}`);
            }
          }
        }
        if (path !== "/") {
          await click('.auth-back-home');
          await waitFor("location.pathname === '/' && document.querySelector('.lp-hero')");
        }
      }
      await navigate("/", '.lp[data-checking="false"]');
      await click('[data-testid="open-research-demo"]');
      await waitFor("document.querySelector('.pub-demo')");
      for (const width of [360, 390, 430, 768, 1366, 1440, 1920]) {
        await resize(width);
        await layoutCheck("/#platform-open", width);
        if (screens && locale === "id" && [390, 1440].includes(width)) {
          await evaluate("document.querySelector('.pub-demo').scrollIntoView({block:'start'})");
          await screenshot(`demo-${locale}-${width}`);
        }
      }
      await click('.pub-demo-toggle button:nth-child(2)');
      assert.equal(await evaluate("document.querySelector('.pub-demo-toggle button:nth-child(2)').getAttribute('aria-pressed')"), "true");
      await checkFocus('.lp-switch button', "rgb(114, 170, 160)");
      await checkFocus('#limits a', "rgb(36, 96, 90)");
      await checkFocus('.pub-demo button', "rgb(114, 170, 160)");
      await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: languageInit.identifier });
    }

    await resize(1440);
    await navigate("/", '.lp[data-checking="false"]');
    await waitFor("document.querySelector('.lp-lens-art use')");
    await waitFor("performance.getEntriesByType('resource').some(entry => entry.name.includes('/illustrations/research-lens.svg'))");
    assert.ok(await evaluate("document.querySelectorAll('[data-reveal=pending]').length > 0"), "Offscreen sections wait for viewport entry");
    await click('.lp-note-evidence button[aria-describedby=lp-factor-against]');
    assert.equal(await evaluate("document.querySelector('.lp-hero-note').dataset.evidence"), "against");
    if (screens) {
      await evaluate("scrollTo({top:0,behavior:'instant'})");
      await screenshot("lens-against-1440");
    }
    await key("Tab", 9);
    await waitFor("document.activeElement?.getAttribute('aria-describedby') === 'lp-factor-coverage'");
    await key("Enter", 13);
    await waitFor("document.querySelector('.lp-hero-note').dataset.evidence === 'coverage'");
    await checkFocus('.lp-note-evidence button[aria-describedby=lp-factor-coverage]', "rgb(36, 96, 90)");
    await evaluate("document.querySelector('#workflow').scrollIntoView({behavior:'instant'})");
    await waitFor("[...document.querySelectorAll('.lp-workflow-list li')].every(node => node.dataset.reveal === 'visible')");
    await evaluate("Promise.all(document.querySelector('.lp-workflow-list').getAnimations({subtree:true}).map(animation => animation.finished.catch(() => {})))");
    assert.ok(await evaluate("[...document.querySelectorAll('.lp-workflow-list li')].every(node => getComputedStyle(node).opacity === '1')"), "Entered workflow remains readable");
    if (screens) await screenshot("workflow-revealed-1440");
    await evaluate("scrollTo({top:0,behavior:'instant'})");
    await evaluate("document.querySelector('#workflow').scrollIntoView({behavior:'instant'})");
    assert.ok(await evaluate("[...document.querySelectorAll('.lp-workflow-list li')].every(node => node.dataset.reveal === 'visible')"), "Reveals do not replay");
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await waitFor("!document.querySelector('[data-reveal=pending]')");
    await navigate("/", '.lp[data-checking="false"]');
    assert.equal(await evaluate("document.querySelectorAll('[data-reveal=pending]').length"), 0);
    assert.equal(await evaluate("document.getAnimations().length"), 0, "Reduced motion disables entrance animations");
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await send("Emulation.setScriptExecutionDisabled", { value: true });
    try {
      const loaded = new Promise(done => { pageLoaded = done; });
      await send("Page.navigate", { url: origin + "/" });
      await loaded;
      assert.ok(await evaluate("document.querySelector('.lp-hero-note use')"));
      assert.equal(await evaluate("document.querySelectorAll('[data-reveal=pending]').length"), 0);
      assert.ok(await evaluate("getComputedStyle(document.querySelector('#workflow')).opacity === '1'"), "Prerender stays readable without JavaScript");
    } finally { await send("Emulation.setScriptExecutionDisabled", { value: false }); }

    await resize(390);
    await navigate("/login?mode=signup&source=fixture#details", "form");
    assert.equal(await evaluate("location.pathname + location.search + location.hash"), "/register?source=fixture#details");
    await navigate("/portfolio", 'input[autocomplete="current-password"]');
    assert.equal(await evaluate("location.pathname"), "/login");
    await click('button[type="submit"]');
    assert.equal(await evaluate("document.querySelector('input[type=email]').validity.valueMissing"), true);
    assert.ok(!requests.some(request => request.method === "POST"), "Native validation prevents empty submissions");
    await click('.pub-password-toggle');
    assert.equal(await evaluate("document.querySelector('input[autocomplete=current-password]').type"), "text");
    await checkFocus('.pub-password-toggle', "rgb(36, 96, 90)");
    await resize(1440);
    await checkFocus('.auth-brand .pub-logo', "rgb(114, 170, 160)");
    await resize(390);
    for (const state of ["closed", "unavailable"]) {
      registration = state;
      await navigate("/register", "main");
      await waitFor("!document.querySelector('input[autocomplete=new-password]')");
      assert.equal(await evaluate("Boolean(document.querySelector('input[autocomplete=new-password]'))"), false);
    }
    registration = "open";
    await navigate("/", '.lp[data-checking="false"]');
    const menuSelector = 'button[aria-controls="lp-menu"]';
    await click(menuSelector);
    await waitFor("document.querySelector('#lp-menu').hidden === false");
    await key("Escape", 27);
    assert.equal(await evaluate("document.querySelector('#lp-menu').hidden"), true);
    assert.equal(await evaluate(`document.activeElement === document.querySelector(${JSON.stringify(menuSelector)})`), true);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.lp button')).transitionDuration"), "0s");
    const pdfChunk = readdirSync("dist/static").find(name => /^analysisPdf-.*[.]js$/.test(name));
    const report = await evaluate(`(async () => {
      const exports = await import(${JSON.stringify(`/static/${pdfChunk}`)});
      const build = Object.values(exports).find(value => typeof value === 'function' && value.constructor.name === 'AsyncFunction');
      const labels = Object.fromEntries(['title','generated','timeframe','recommendation','confidence','horizon','entry','target','stop','rationale','strategy','notHolding','holding','conditions','invalidatedIf','agents','disclaimer','disclaimerBody','page'].map(key => [key,key === 'disclaimerBody' ? 'Fixture research disclaimer remains readable' : key]));
      const blob = await build({ticker:'DEMO-A',language:'en',timeframe:'1d',generatedAt:'2026-12-31',agents:{},labels});
      const text = await blob.text();
      return {size:blob.size,image:text.includes('/Subtype /Image'),brand:text.includes('AIDSS'),textOutput:text.includes('/BaseFont /Helvetica')};
    })()`);
    assert.ok(report.image && report.brand && report.textOutput, "Branded PDF retains logo, product metadata and text fonts");
    pdfBytes = report.size;
    signedIn = true;
    for (const language of ["id", "en"]) {
      locale = language;
      const session = await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.clear();localStorage.setItem('aidss.locale',${JSON.stringify(locale)});localStorage.setItem('aidss.token','brand-fixture-session');window.WebSocket=class {send(){}close(){}};` });
      await resize(1440);
      await navigate("/watchlist", '#app-sidebar img');
      assert.match(await evaluate("document.querySelector('#app-sidebar img').src"), /branding\/logo-horizontal-reverse\.svg$/);
      await layoutCheck("/watchlist", 1440);
      if (screens && locale === "id") await screenshot("workspace-id-1440");
      await resize(390);
      await layoutCheck("/watchlist", 390);
      await click('header button[aria-haspopup="dialog"]');
      await waitFor("document.querySelector('[role=dialog] img')?.complete");
      assert.match(await evaluate("document.querySelector('[role=dialog] img').src"), /branding\/logo-horizontal-reverse\.svg$/);
      if (screens && locale === "id") await screenshot("workspace-drawer-id-390");
      await key("Escape", 27);
      await waitFor("!document.querySelector('[role=dialog]')");
      for (const route of ["/login", "/register"]) {
        await navigate(route, 'header button[aria-haspopup="dialog"]');
        await waitFor("location.pathname === '/watchlist'");
      }
      await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: session.identifier });
    }
    assert.deepEqual(errors, [], "No browser exceptions, console errors or unexpected network");
    const jsBytes = measuredInitialScripts.reduce((sum, path) => sum + gzipSync(readFileSync(`dist${path}`)).length, 0);
    assert.ok(jsBytes <= 175550, `Initial JS ${jsBytes} exceeds 175550 gzip bytes`);
    console.log(JSON.stringify({ layoutCases: 60, locales: ["id", "en"], widths: [360, 390, 430, 768, 1366, 1440, 1920], initialJsGzipBytes: jsBytes, initialScripts: measuredInitialScripts, pdfBytes, browserErrors: errors, apiMethods: [...new Set(requests.filter(request => request.path.startsWith("/api/")).map(request => `${request.method} ${request.path}`))], artifacts }, null, 2));
  }
} catch (error) {
  console.error(JSON.stringify({ browserErrors: errors, recentRequests: requests.slice(-12), page: await evaluate("document.body.innerText.slice(0, 2200)").catch(() => "unavailable") }, null, 2));
  await screenshot("failed-check").catch(() => {});
  throw error;
} finally {
  const closed = chrome.exitCode === null && chrome.signalCode === null ? once(chrome, "close") : Promise.resolve();
  await send("Browser.close", {}, null).catch(() => chrome.kill());
  await closed;
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
