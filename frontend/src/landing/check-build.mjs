// Run from frontend after building. Chrome uses pipes and an isolated profile; nothing is served over HTTP.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { JSDOM } from "jsdom";

const html = readFileSync("dist/index.html", "utf8");
const { document: initial } = new JSDOM(html).window;
const preview = new URL(initial.querySelector('meta[property="og:image"]').content);
assert.equal(preview.origin, "https://aidss.zedth.my.id");
if (!process.argv.includes("--preview")) {
  const png = readFileSync(`dist${preview.pathname}`);
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
}
assert.equal(initial.documentElement.lang, "id");
assert.match(initial.title, /AIDSS: rekomendasi saham/);
assert.match(initial.querySelector('meta[name="description"]').content, /Bursa Efek Indonesia/);
assert.equal(initial.querySelector('meta[name="robots"]').content, "noindex");
assert.equal(initial.querySelector('link[rel="canonical"]').href, "https://aidss.zedth.my.id/");
assert.equal(initial.querySelector('meta[property="og:title"]').content, initial.title);
assert.equal(initial.querySelector('meta[property="og:description"]').content, initial.querySelector('meta[name="description"]').content);
assert.doesNotMatch(html, /__LANDING_|__APP_NAME__/);
assert.ok(!existsSync("dist/sitemap.xml"));
assert.match(initial.querySelector("#root h1").textContent, /bukti sebaliknya/);
assert.match(initial.querySelector("#kartu article").textContent, /CONTOH, BUKAN REKOMENDASI/);
assert.equal(initial.querySelectorAll("main section").length, 7);
assert.equal(initial.querySelectorAll('a[href*="signup"]').length, 0);
assert.match(initial.querySelector("footer").textContent, /Versi [\w-]{6,}/);
assert.equal(readFileSync("dist/robots.txt", "utf8").trim().replaceAll("\r", ""), "User-agent: *\nAllow: /");
const css = readFileSync(`dist${initial.querySelector('link[rel="stylesheet"]').getAttribute("href")}`, "utf8");
const fonts = [...initial.querySelectorAll('link[rel="preload"][as="font"]')];
assert.equal(fonts.length, 3);
assert.ok(html.indexOf(fonts.at(-1).href) < html.indexOf('<script type="module"'), "Preload the headline fonts before the application bundle");
for (const font of fonts) {
  assert.match(font.href, /^\/fonts\/.+\.[a-f0-9]{12}\.woff2$/);
  assert.ok(css.includes(font.href));
  assert.equal(readFileSync(`dist${font.href}`).toString("ascii", 0, 4), "wOF2");
}
console.log("Gzipped HTML/CSS bytes:", gzipSync(html).length, gzipSync(css).length);
console.log("Font bytes:", fonts.reduce((sum, font) => sum + readFileSync(`dist${font.href}`).length, 0));

const executable = process.env.CHROME_PATH ?? (process.platform === "win32"
  ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "chromium");
const profile = mkdtempSync(resolve("node_modules/.tmp/landing-"));
const chrome = spawn(executable, [
  "--headless", "--remote-debugging-pipe", "--disable-background-networking", "--disable-component-update",
  "--disable-extensions", "--disable-default-apps", "--no-first-run", "--disable-sync", "--no-default-browser-check",
  "--host-resolver-rules=MAP * ~NOTFOUND", `--user-data-dir=${profile}`, "about:blank",
], { stdio: ["ignore", "ignore", "inherit", "pipe", "pipe"] });
const pending = new Map();
const issues = [];
const types = { ".html": "text/html", ".svg": "image/svg+xml", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2" };
const origin = "https://landing.invalid";
let next = 0;
let sessionId;
let loaded;
let registration = { registration_open: false };
function send(method, params = {}, session = sessionId) {
  return new Promise((done, fail) => {
    const id = ++next;
    pending.set(id, { done, fail });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId: session ?? undefined }) + "\0");
  });
}

function respond({ requestId, request }) {
  const url = new URL(request.url);
  const path = ["/", "/login"].includes(url.pathname) ? "/index.html" : url.pathname;
  const fixture = path === "/api/auth/registration-status" ? registration
    : path === "/api/auth/me" ? { id: "fixture", role: "user" } : undefined;
  const type = fixture ? "application/json" : types[extname(path)];
  if (url.origin !== origin || request.method !== "GET" || !type || path.includes("..") || (!fixture && !existsSync(`dist${path}`))) {
    issues.push(`Unexpected request: ${url.pathname}`);
    return send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  }
  const data = fixture ? Buffer.from(JSON.stringify(fixture)) : readFileSync(`dist${path}`);
  return send("Fetch.fulfillRequest", {
    requestId, responseCode: 200, body: data.toString("base64"),
    responseHeaders: [{ name: "Content-Type", value: type }],
  });
}

let buffer = "";
chrome.stdio[4].setEncoding("utf8").on("data", (chunk) => {
  const messages = (buffer + chunk).split("\0");
  buffer = messages.pop();
  for (const message of messages) {
    const { id, result, error, method, params } = JSON.parse(message);
    if (id) {
      const call = pending.get(id);
      pending.delete(id);
      if (error) call.fail(new Error(error.message));
      else call.done(result);
    } else if (method === "Fetch.requestPaused") void respond(params);
    else if (method === "Page.loadEventFired") loaded?.();
    else if (method === "Runtime.exceptionThrown") issues.push(params.exceptionDetails.exception?.description);
    else if (method === "Runtime.consoleAPICalled" && params.type === "error") issues.push(params.args[0]?.value);
  }
});

async function evaluate(expression) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
  return result.value;
}
const frame = "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))";
const resize = (width, height = 900) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

// A load event can precede both hydration and the asynchronous auth / registration responses.
async function waitFor(selector) {
  await evaluate(`new Promise((done, fail) => {
    const observer = new MutationObserver(check);
    const timeout = setTimeout(() => { observer.disconnect(); fail(new Error('Missing ' + ${JSON.stringify(selector)})); }, 5000);
    function check() {
      if (document.querySelector(${JSON.stringify(selector)})) {
        clearTimeout(timeout);
        observer.disconnect();
        done(true);
      }
    }
    observer.observe(document.body, { childList: true, attributes: true, subtree: true });
    check();
  })`);
}

async function navigate(path) {
  const ready = new Promise(done => { loaded = done; });
  await send("Page.navigate", { url: origin + path });
  await ready;
  await waitFor(path.startsWith('/login') ? 'form [aria-busy="false"], form [autocomplete="new-password"]'
    : path.includes('signedIn') ? '#ruang a' : '.lp[data-checking="false"] [aria-busy="false"]');
  await evaluate(`document.fonts.ready.then(() => ${frame})`);
}

async function key(name) {
  const key = { key: name, code: name, windowsVirtualKeyCode: { Tab: 9, Enter: 13, Escape: 27 }[name] };
  await send("Input.dispatchKeyEvent", { ...key, type: "keyDown", text: name === "Enter" ? "\r" : "" });
  await send("Input.dispatchKeyEvent", { ...key, type: "keyUp" });
  await evaluate(frame);
}

async function keyboard(locale) {
  await resize(390);
  await navigate(`/?locale=${locale}`);
  const id = locale === "id";
  assert.equal(await evaluate("document.documentElement.lang"), locale);
  assert.equal(await evaluate("initialPage.visible"), id, "Only show matching static content before startup");
  assert.equal(await evaluate("initialPage.node === document.querySelector('h1')"), id, "Indonesian should hydrate in place");
  assert.match(await evaluate("document.title"), id ? /rekomendasi saham/ : /stock recommendations/);
  assert.match(await evaluate(`document.querySelector('meta[name="description"]').content`), id ? /Bursa Efek/ : /Stock Exchange/);
  const { nodes } = await send("Accessibility.getFullAXTree");
  const role = name => nodes.filter(n => !n.ignored && n.role?.value === name);
  const text = role("StaticText").map(n => n.name.value).join(" ");
  assert.match(text, id ? /di atas rata-rata/ : /above its long-term average/);
  assert.match(text, id ? /Volume melemah/ : /Volume is weakening/);
  assert.match(text, id ? /BUKAN REKOMENDASI/ : /NOT A RECOMMENDATION/);
  assert.equal(role("article")[0].name.value, id ? "Emiten Contoh" : "Sample Issuer");
  const titles = await evaluate(`Array.from(document.querySelectorAll('#lp-hero-title, #lp-limits-title'), el => el.textContent)`);
  for (const title of titles) assert.ok(role("heading").some(n => n.name.value === title), `Accessible heading: ${title}`);
  const levels = role("heading").map(n => n.properties.find(p => p.name === "level").value.value);
  assert.equal(levels[0], 1);
  assert.equal(levels.filter(n => n === 1).length, 1);
  assert.equal(levels.filter(n => n === 2).length, 6);
  assert.ok(levels.every((level, i) => !i || level <= levels[i - 1] + 1));

  const focused = selector => evaluate(`document.activeElement.matches('${selector}')`);
  const count = await evaluate(`Array.from(document.querySelectorAll('a,button')).filter(el => el.offsetHeight).length`);
  let annotations = 0;
  for (let i = 0; i < count; i++) {
    await key("Tab");
    const focus = await evaluate(`(() => {
      const el = document.activeElement;
      const r = el.getBoundingClientRect();
      const center = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
      return el.matches('a,button:enabled') && el.contains(center) && parseFloat(getComputedStyle(el).outlineWidth) >= 2
        ? null : el.outerHTML.slice(0,100);
    })()`);
    if (focus) issues.push(`${locale} keyboard focus: ${focus}`);
    if (i === 0) {
      assert.ok(await focused('a[href="#main-content"]'));
      if (await evaluate(`parseFloat(getComputedStyle(document.activeElement).transitionDuration) > 0`)) {
        issues.push(`${locale} skip link fades through low contrast on focus`);
      }
    }
    if (await focused('[aria-controls="lp-menu"]')) {
      const bounds = 'JSON.stringify(document.activeElement.getBoundingClientRect())';
      const closed = await evaluate(bounds);
      await key("Enter");
      if (await evaluate(bounds) !== closed) issues.push(`${locale} menu toggle moves on expansion`);
      await key("Tab");
      assert.ok(await focused('#lp-menu a[href="#kartu"]'));
      await key("Escape");
      assert.ok(await focused('[aria-expanded="false"]'));
    }
    if (await focused(".lp-annotation")) {
      await key("Enter");
      assert.ok(await focused('.lp-annotation[aria-pressed="true"]'));
      assert.ok(await evaluate(`document.querySelector('#kartu [role=status]').textContent.length > 10`));
      annotations++;
    }
  }
  assert.equal(annotations, 6);
  assert.equal(await evaluate(`document.querySelectorAll('.lp-field[data-active="true"]').length`), 1);
  assert.ok(await focused("footer a:last-child"));
  const interaction = await evaluate("vitals.interaction");
  console.log(locale, "slowest measured keyboard interaction:", interaction ?? "<16 ms");
  if (interaction?.ms > 200) issues.push(`${locale} keyboard interaction above 200 ms`);
}

async function changeMotion(locale) {
  const spread = `getComputedStyle(document.querySelector('.lp-stack')).getPropertyValue('--p')`;
  const setMotion = value => send("Emulation.setEmulatedMedia", {
    media: "screen", features: [{ name: "prefers-reduced-motion", value }],
  });
  await setMotion("reduce");
  await evaluate(frame);
  const rest = await evaluate(spread);
  await evaluate("scrollTo(0, 0)");
  await evaluate(frame);
  if (await evaluate(spread) !== rest) issues.push(`${locale} stack still moves after enabling reduced motion`);
  await setMotion("no-preference");
  await evaluate(frame);
  const start = await evaluate(spread);
  await evaluate(`document.querySelector('#kartu').scrollIntoView()`);
  await evaluate(frame);
  if (await evaluate(spread) === start) issues.push(`${locale} stack does not resume`);
}

async function tapNotes() {
  await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  for (const [index, selected] of [[0, true], [1, true], [1, false]]) {
    const selector = `.lp-sample li:nth-child(${index + 1}) button`;
    await evaluate(`document.querySelector('${selector}').scrollIntoView({block:'center'})`);
    await evaluate(frame);
    const point = await evaluate(`(() => {
      const r = document.querySelector('${selector}').getBoundingClientRect();
      return {x:r.left + r.width / 2, y:r.top + r.height / 2};
    })()`);
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await waitFor(`${selector}[aria-pressed="${selected}"]`);
    assert.equal(await evaluate(`document.querySelectorAll('.lp-field[data-active="true"]').length`), Number(selected));
  }
  await send("Emulation.setTouchEmulationEnabled", { enabled: false });
}

async function navigation(locale) {
  const click = async selector => {
    await evaluate(`document.querySelector('${selector}').click()`);
    await evaluate(frame);
  };
  const other = locale === "id" ? "en" : "id";
  for (const lang of [other, locale]) {
    await click(`header button[lang="${lang}"]`);
    await waitFor(`html[lang="${lang}"] header button[lang="${lang}"][aria-pressed="true"]`);
  }
  for (const area of ["#lp-menu", "footer nav", ".lp-bar nav"]) {
    if (area === ".lp-bar nav") await resize(1440);
    for (const id of ["kartu", "lapisan", "batas", "ruang"]) {
      if (area === "#lp-menu") await click('header button[aria-expanded]');
      await click(`${area} a[href="#${id}"]`);
      assert.equal(await evaluate("location.hash"), `#${id}`);
      await waitFor(`${area} a[href="#${id}"][aria-current="location"]`);
      assert.ok(await evaluate(`document.querySelector('#${id} h2').getBoundingClientRect().top >= document.querySelector('header').offsetHeight`));
    }
  }
  await click('header a[href="#main-content"]');
  assert.ok(await evaluate("scrollY === 0 && document.activeElement.id === 'main-content'"));
  await resize(390);
  for (const action of ["#lp-hero-title", "#lp-closing"]) {
    await click(`${action} ~ [data-access] a[href="#kartu"]`);
    assert.equal(await evaluate("location.hash"), "#kartu");
    await click('header a[href="#main-content"]');
  }
  await click('header a[href="/login"]');
  await waitFor('input[autocomplete="current-password"]');
  assert.equal(await evaluate("location.pathname"), "/login");
}

async function capture(locale, width, scale) {
  const save = async (name, options = {}) => {
    const { data } = await send("Page.captureScreenshot", options);
    writeFileSync(`node_modules/.tmp/${locale}-${width}-${scale}${name}.png`, Buffer.from(data, "base64"));
  };
  await save("");
  if (scale === 100 && width !== 1024) {
    const { cssContentSize } = await send("Page.getLayoutMetrics");
    await save("-full", { captureBeyondViewport: true, clip: { ...cssContentSize, scale: width === 390 ? 0.85 : 0.6 } });
  }
}

// Regenerate the social artwork from the actual headline, fonts and five drawings with --preview.
async function makePreview() {
  await resize(1200, 630);
  await evaluate(`{
    const badge = document.querySelector('header a').cloneNode(true);
    const headline = document.querySelector('h1').cloneNode(true);
    const stack = document.querySelector('.lp-stack').cloneNode(true);
    const page = document.createElement('div');
    page.className = 'lp';
    page.style = 'width:1200px;height:630px;padding:0 64px;display:grid;grid-template-columns: 590px 1fr;align-items:center';
    const left = document.createElement('div');
    badge.querySelector('img').style = 'width:44px;height:44px';
    badge.querySelector('span').style.fontSize = '30px';
    badge.style = 'gap:18px;margin-bottom:64px';
    headline.style = 'font-size:71px;line-height:1.06;text-wrap:balance';
    headline.querySelector('em').style.whiteSpace = 'nowrap';
    stack.style = '--p:1;transform:scale(1.08)';
    left.append(badge, headline);
    page.append(left, stack);
    document.body.replaceChildren(page);
    scrollTo(0,0);
  }`);
  await evaluate(`document.fonts.ready.then(() => ${frame})`);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync("public/landing-preview.png", Buffer.from(data, "base64"));
}

function phoneActions() {
  const box = (el) => el.getBoundingClientRect();
  for (const group of document.querySelectorAll(".lp-actions")) {
    const [primary, secondary] = group.children;
    if (box(primary).top !== box(secondary).top) return "phone actions split across two rows";
    for (const action of [primary, secondary]) {
      const label = document.createRange();
      label.selectNodeContents(action);
      if (label.getClientRects().length > 1) return `phone action wraps: ${action.textContent}`;
    }
  }
  return null;
}

function inspect() {
  const errors = [];
  const box = (el) => el.getBoundingClientRect();
  if (document.documentElement.scrollWidth > innerWidth) {
    const outside = [...document.querySelectorAll('.lp *')].filter(el => box(el).right > innerWidth);
    errors.push(`horizontal overflow: ${outside.slice(0, 4).map(el => `${el.tagName}.${el.className} ${box(el).right}`)}`);
  }
  if (!document.querySelector('header a[href="/login"]')?.offsetHeight) errors.push("no sign-in");
  const header = document.querySelector("header");
  const language = getComputedStyle(header.querySelector('[aria-pressed="true"]'));
  if (language.textDecorationLine !== "underline" || language.textDecorationThickness !== "2px") {
    errors.push("selected language lacks its distinct underline");
  }
  if (document.querySelector("#batas time").getClientRects().length > 1) errors.push("disclosure date splits across lines");
  if (getComputedStyle(header).position === "sticky" &&
      header.offsetHeight > parseFloat(getComputedStyle(document.querySelector("#kartu")).scrollMarginTop)) {
    errors.push(`sticky header covers anchor targets (${header.offsetHeight}px)`);
  }
  const textSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const issuer = document.querySelector("#lp-issuer");
  if (box(issuer).height > 2 * parseFloat(getComputedStyle(issuer).lineHeight)) errors.push("sample issuer breaks mid-word");
  for (const heading of document.querySelectorAll("h1,h2")) {
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    const end = document.createRange();
    while (walker.nextNode()) {
      const text = walker.currentNode;
      for (const word of text.data.matchAll(/\p{L}{2,}/gu)) {
        const offset = word.index + word[0].length;
        end.setStart(text, offset - 2);
        end.setEnd(text, offset);
        if (end.getClientRects().length > 1) errors.push(`isolated last letter in heading: ${word[0]}`);
      }
    }
  }
  if (innerWidth / textSize < 28) {
    for (const selector of [".lp-field dl", "#ruang li > :first-child", "[aria-labelledby=lp-confidence-title] dl > div", "footer nav"]) {
      const [first, second] = document.querySelector(selector).children;
      if (box(first).bottom > box(second).top) errors.push(`cramped columns: ${selector}`);
    }
  }
  for (const el of document.querySelectorAll("h1,h2,h3,p,dt,dd,button,a,header")) {
    if (el.offsetWidth > 1 && el.scrollWidth > el.clientWidth + 1) errors.push(`clipped: ${el.textContent.slice(0, 18)}`);
  }
  for (const el of document.querySelectorAll(".lp-index")) {
    if (el.offsetWidth !== el.offsetHeight) errors.push("oval marker");
    if (!getComputedStyle(el, "::before").content.includes("lower-roman")) errors.push("digits on sample marker");
  }
  for (const el of document.querySelectorAll("a,button")) {
    if (el.offsetHeight <= 1) continue;
    if (box(el).height < 44 || box(el).width < 44) errors.push(`small: ${el.textContent}`);
    if (getComputedStyle(el).cursor !== "pointer") errors.push(`cursor: ${el.textContent}`);
  }
  for (const stack of document.querySelectorAll(".lp-stack")) {
    if (!stack.offsetWidth) continue;
    const spread = stack.style.getPropertyValue("--p");
    stack.style.setProperty("--p", "1");
    const planes = [...stack.querySelectorAll(".lp-plane")].map(box);
    const bounds = box(stack);
    if (planes.some(p => p.top < bounds.top || p.bottom > bounds.bottom || p.left < bounds.left || p.right > bounds.right)) {
      errors.push(`clipped drawing: ${stack.dataset.placement}`);
    }
    const section = stack.closest("section");
    for (const node of section.querySelectorAll("h1,h2,h3,p,figcaption,a")) {
      const rect = box(node);
      if (planes.some(p => p.top < rect.bottom && p.bottom > rect.top && p.left < rect.right && p.right > rect.left)) {
        errors.push(`overlap: ${node.textContent.slice(0, 24)}`);
      }
    }
    stack.style.setProperty("--p", spread);
  }
  return errors;
}

try {
  const { targetInfos } = await send("Target.getTargets");
  const { targetId } = targetInfos.find(t => t.type === "page");
  ({ sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }));
  await Promise.all([send("Page.enable"), send("Runtime.enable"), send("Fetch.enable"), send("Network.setCacheDisabled", { cacheDisabled: true })]);
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `
    const params = new URLSearchParams(location.search);
    localStorage.setItem('aidss.locale', params.get('locale') || 'id');
    if (params.has('signedIn')) localStorage.setItem('aidss.token', 'offline-fixture');
    else localStorage.removeItem('aidss.token');
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return;
      const node = document.querySelector('h1');
      window.initialPage = { node, visible: getComputedStyle(node).visibility === 'visible',
        actionVisible: getComputedStyle(document.querySelector('header [data-access]')).visibility === 'visible' };
    });
    window.vitals = {cls: 0};
    new PerformanceObserver(list => {for (const e of list.getEntries()) {
      if (e.interactionId && e.duration > (vitals.interaction?.ms ?? 0)) {
        vitals.interaction = { ms: e.duration, keyEvent: e.name, target: e.target?.textContent.slice(0, 25),
          inputDelay: Math.round(e.processingStart - e.startTime), processing: Math.round(e.processingEnd - e.processingStart) };
      }
    }}).observe({type:'event', durationThreshold:16});
    new PerformanceObserver(list => {for(const e of list.getEntries()) vitals.lcp = e.startTime})
      .observe({type:'largest-contentful-paint', buffered:true});
    new PerformanceObserver(list => {for(const e of list.getEntries()) if (!e.hadRecentInput) vitals.cls += e.value})
      .observe({type:'layout-shift', buffered:true});
  ` });
  for (const width of [390, 1440]) {
    await resize(width);
    const runs = [];
    for (let i = 0; i < 3; i++) {
      await navigate(`/?run=${width}-${i}`);
      await send("Page.captureScreenshot");
      await evaluate(frame);
      runs.push(await evaluate("vitals"));
    }
    console.log(width, runs);
    const median = key => runs.map(v => v[key]).sort((a,b) => a - b)[1];
    assert.ok(runs.every(v => v.lcp > 0) && median("lcp") <= 2500 && median("cls") <= 0.1);
  }
  const scripts = await evaluate(`performance.getEntriesByType('resource').map(r=>new URL(r.name).pathname).filter(p=>p.endsWith('.js'))`);
  const js = [...new Set(scripts)].reduce((total, p) => total + gzipSync(readFileSync(`dist${p}`)).length, 0);
  console.log("Gzipped JS bytes:", js);
  if (js > 175550) issues.push("first-load JS exceeds baseline");
  for (const locale of ["id", "en"]) {
    const checkActions = async state => {
      const error = await evaluate(`(${phoneActions})()`);
      if (error) issues.push(`${locale} 390 ${state}: ${error}`);
    };
    await keyboard(locale);
    await checkActions("closed");
    await changeMotion(locale);
    await tapNotes();
    await evaluate("scrollTo(0,0)");
    for (const width of [320, 375, 390, 500, 768, 820, 1023, 1024, 1440, 1920]) {
      await resize(width);
      for (const scale of [100, 200]) {
        await evaluate(`document.documentElement.style.fontSize='${scale}%'`);
        await evaluate(frame);
        const errors = await evaluate(`(${inspect})()`);
        if (errors.length) issues.push(`${locale} ${width} at ${scale}%: ${[...new Set(errors)].join(", ")}`);
        if (process.argv.includes("--screens") && [390, 1024, 1440].includes(width)) await capture(locale, width, scale);
      }
    }
    await evaluate("document.documentElement.style.fontSize=''");
    await send("Emulation.setEmulatedMedia", { media: "print" });
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('main section, .lp-reveal')).every(el =>
      el.offsetHeight && getComputedStyle(el).visibility === 'visible' && getComputedStyle(el).opacity === '1')`));
    await send("Emulation.setEmulatedMedia", { media: "screen" });
    await resize(390);
    await navigation(locale);
    await send("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await resize(390);
    await navigate(`/?locale=${locale}&signedIn`);
    await checkActions("signed in");
    assert.equal(await evaluate("initialPage.actionVisible"), false);
    assert.ok(await evaluate(`document.querySelectorAll('#ruang a').length === 6 && !document.querySelector('a[href^="/login"]')`));
    const rest = await evaluate(`getComputedStyle(document.querySelector('.lp-stack')).getPropertyValue('--p')`);
    await evaluate(`document.querySelector('#kartu').scrollIntoView()`);
    await evaluate(frame);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.lp-stack')).getPropertyValue('--p')`), rest);
    await waitFor('header a[href="#kartu"][aria-current="location"]');
    registration = {};
    await navigate(`/login?mode=signup&locale=${locale}`);
    assert.ok(await evaluate(`!!document.querySelector('[autocomplete="current-password"]') && !document.querySelector('[autocomplete="new-password"]')`));
    registration = { registration_open: true };
    await navigate(`/?locale=${locale}&open`);
    await checkActions("open");
    assert.equal(await evaluate(`document.querySelectorAll('main a[href="/login?mode=signup"]').length`), 2);
    await evaluate(`document.querySelector('.lp-actions a').click()`);
    await waitFor('[autocomplete="new-password"]');
    assert.equal(await evaluate("location.pathname + location.search"), "/login?mode=signup");
    assert.equal(await evaluate("document.title"), "AIDSS");
    await navigate(`/login?mode=signup&locale=${locale}`);
    assert.equal(await evaluate("initialPage.visible"), false);
    assert.ok(await evaluate(`!!document.querySelector('[autocomplete="new-password"]') && !document.querySelector('.lp')`));
    assert.equal(await evaluate("document.title"), "AIDSS");
    assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth`));
    registration = { registration_open: false };
    await send("Emulation.setEmulatedMedia", { media: "screen", features: [] });
  }
  assert.deepEqual(issues, []);
  if (process.argv.includes("--preview")) {
    await navigate("/");
    await makePreview();
  }
  console.log("Both languages passed at all widths.");
} finally {
  const closed = once(chrome, "close");
  await send("Browser.close", {}, null);
  await closed;
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
