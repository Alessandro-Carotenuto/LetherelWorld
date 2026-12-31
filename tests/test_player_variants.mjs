import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium"
].filter(Boolean);
let browserPath;
for (const candidate of candidates) {
  try { await access(candidate); browserPath = candidate; break; } catch {}
}

async function until(read, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const result = await read(); if (result) return result; } catch {}
    await delay(100);
  }
  throw new Error("Tempo di attesa esaurito.");
}

test("i ritratti dei PG alternano le varianti e il modulo le configura", {
  skip: !browserPath && "Chrome o Edge non trovato. Imposta CHROME_PATH."
}, async () => {
  const requests = new Set();
  let releaseCalendar;
  const calendarGate = new Promise(resolve => { releaseCalendar = resolve; });
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".json": "application/json", ".png": "image/png", ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml" };
  const asset = "media/tavolo/mappe/battlemaps/asset-propri/terreni/roccia-viva-fratturata-varianti-2x2.png";
  const catalog = {
    sources: [{ id: "local", name: "Asset locali" }],
    families: [{ id: "roccia-viva", name: "Roccia viva", source: "local", category: "Terreni e pavimenti", width: 1, height: 1,
      variants: [0, 1].map(index => ({ id: `${asset}#${index}`, url: `../${asset}`, label: `Variante ${index + 1}`,
        aspect: 1, crop: [index / 2, 0, .5, .5] })) }]
  };
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      requests.add(path);
      if (path === "/api/battlemap-assets") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(catalog));
        return;
      }
      if (path === "/assets/data/calendario.json") await calendarGate;
      const file = resolve(root, "." + (path.endsWith("/") ? path + "index.html" : path));
      if (relative(root, file).startsWith("..")) throw new Error("Percorso non valido");
      const data = await readFile(file);
      res.writeHead(200, { "Content-Type": mime[extname(file)] || "application/octet-stream" });
      res.end(data);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const profile = await mkdtemp(join(tmpdir(), "letherel-variants-"));
  const browser = spawn(browserPath, ["--headless=new", "--disable-gpu", "--disable-background-networking",
    ...(process.env.BROWSER_NO_SANDBOX === "1" ? ["--no-sandbox"] : []), "--no-first-run",
    "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`, base + "/#cassa"],
  { windowsHide: true, stdio: "ignore" });
  let socket;
  try {
    const port = await until(async () => (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]);
    const target = await until(async () => {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      return targets.find(page => page.type === "page" && page.url.includes("/#cassa"));
    });
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
    let id = 0;
    const pending = new Map();
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      if (!message.id) return;
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      clearTimeout(request.timer);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const requestId = ++id;
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(`DevTools timeout: ${method}`));
      }, 15000);
      pending.set(requestId, { resolve, reject, timer });
      socket.send(JSON.stringify({ id: requestId, method, params }));
    });
    const evaluate = async expression => {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    };
    const navigation = await send("Page.navigate", { url: base + "/#cassa" });
    assert.equal(navigation.errorText, undefined);
    await until(() => evaluate('Boolean(document.querySelector("#content .cassa-item-card"))'));
    for (const unrelated of ["calendario.json", "avventure.json", "luoghi.json", "players.json", "player-cards/index.json"]) {
      assert.equal(requests.has(`/assets/data/${unrelated}`), false, unrelated);
    }
    await evaluate('location.hash = "#calendario"');
    await until(() => requests.has("/assets/data/calendario.json"));
    await evaluate('location.hash = "#cassa"');
    await until(() => evaluate('document.title.startsWith("Cassa Distretto")'));
    releaseCalendar();
    await until(() => evaluate('performance.getEntriesByName(location.origin + "/assets/data/calendario.json").length > 0'));
    assert.equal(await evaluate('document.title.startsWith("Cassa Distretto")'), true);
    await evaluate('location.hash = "#regno/il-mondo-antico"');
    await until(() => evaluate('Boolean(document.querySelector(\'.world-index a[href="#regno/il-mondo-antico"]\'))'));
    assert.equal(await evaluate('Boolean(document.getElementById("il-mondo-antico"))'), true);
    await evaluate('location.hash = "#rovere"');
    const card = `[...document.querySelectorAll(".member")].find(el => el.textContent.includes("Reginaldo Cristopher Amadeus"))`;
    await until(() => evaluate(`Boolean((${card})?.querySelector(".member-variant-toggle"))`));
    const result = await evaluate(`(() => {
      const card = ${card};
      const button = card.querySelector(".member-variant-toggle");
      const image = card.querySelector(".member-portrait, .simple-card-portrait");
      const original = image.getAttribute("src");
      button.click();
      const variant = image.getAttribute("src");
      const pressed = button.getAttribute("aria-pressed");
      button.click();
      const copy = document.createElement("div");
      insertPlayerCard(copy, { nome: "Senza variante", characterType: "PG", immagine: "./a.png", hasVariant: false });
      insertPlayerCard(copy, { nome: "NPC", characterType: "NPC", immagine: "./a.png", hasVariant: true, variantImage: "./b.png" });
      const otherButtons = copy.querySelectorAll(".member-variant-toggle").length;
      const simple = insertPlayerCard(copy, { nome: "PG semplice", characterType: "PG", simpleCard: true,
        immagine: "./a.png", hasVariant: true, variantImage: "./b.png" });
      const simpleButton = simple.querySelector(".member-variant-toggle");
      const simpleImage = simple.querySelector(".simple-card-portrait");
      simpleButton.click();
      const simpleSwitched = simpleImage.getAttribute("src") === "./b.png";
      simpleImage.dispatchEvent(new Event("error"));
      return { original, variant, pressed, restored: image.getAttribute("src"),
        released: button.getAttribute("aria-pressed"), otherButtons, simpleSwitched,
        fallback: simpleImage.getAttribute("src"), disabled: simpleButton.disabled };
    })()`);
    assert.match(result.original, /Reginaldo - pupille scure\.png$/);
    assert.match(result.variant, /Reginaldo - occhiali da sole\.png$/);
    assert.equal(result.pressed, "true");
    assert.equal(result.restored, result.original);
    assert.equal(result.released, "false");
    assert.equal(result.otherButtons, 0);
    assert.equal(result.simpleSwitched, true);
    assert.equal(result.fallback, "./a.png");
    assert.equal(result.disabled, true);

    await send("Page.navigate", { url: base + "/#cassa" });
    await until(() => evaluate(`Boolean(document.querySelector("#content .cassa-item-card"))`));

    await send("Page.navigate", { url: base + "/local-admin/" });
    await until(() => evaluate(`document.readyState === "complete" && Boolean(window.PlayerAdmin && document.querySelector("#player-form"))`));
    const fields = await evaluate(`(() => {
      const form = document.querySelector("#player-form");
      const type = form.elements.characterType;
      const toggle = form.elements.hasVariant;
      const field = document.querySelector("#player-variant-image-field");
      type.value = "PG"; type.dispatchEvent(new Event("change"));
      const pgVisible = !document.querySelector("#player-has-variant-field").hidden;
      toggle.checked = true; toggle.dispatchEvent(new Event("change"));
      const imageVisible = !field.hidden && !form.elements.variantImage.disabled;
      type.value = "NPC"; type.dispatchEvent(new Event("change"));
      return { pgVisible, imageVisible, npcHidden: field.hidden && toggle.disabled };
    })()`);
    assert.deepEqual(fields, { pgVisible: true, imageVisible: true, npcHidden: true });
    await evaluate('document.querySelector(\'[data-view="cards"]\').click()');
    await until(() => evaluate('Boolean(document.querySelector("#printable-card-preview .print-card"))'));

    await send("Page.navigate", { url: base + "/mapmaker/index.html" });
    await until(() => evaluate('document.getElementById("save-status")?.textContent === "Mappa pronta"'), 25000);
    assert.equal(requests.has("/mapmaker/assets/territori-base-data.js"), false);
    assert.equal(requests.has("/mapmaker/assets/territori-neutral-data.js"), false);
    await evaluate(`(async () => {
      const source = await (await fetch('./assets/territori-base-data.js')).text();
      const map = source.match(/data:image\\/png;base64,[A-Za-z0-9+/=]+/)[0];
      const project = { map, mapName: 'Letherel', width: 2340, height: 1312, states: [], strokes: [], labels: [] };
      const transfer = new DataTransfer();
      transfer.items.add(new File([JSON.stringify(project)], 'legacy.json', { type: 'application/json' }));
      const input = document.getElementById('project-upload');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
    })()`);
    await until(() => evaluate(`JSON.parse(localStorage.getItem('letherel-mapmaker-v1'))?.map === '../media/sito/regno/cartografia/territori-base.png'`));
    await evaluate('document.getElementById("interactive-tab").click()');
    await until(() => evaluate('document.getElementById("interactive-save")?.disabled === false'));
    const disk = await evaluate(`(async () => {
      let disk = await (await fetch('../assets/data/mappa-interattiva.json')).json();
      disk.markers = disk.markers.map(marker => ({ ...marker, iconSize: 61 }));
      let writes = 0;
      const handle = {
        async getFile() { return { text: async () => JSON.stringify(disk) }; },
        async createWritable() {
          return { async write(value) { disk = JSON.parse(value); writes++; }, async close() {} };
        }
      };
      const directory = {
        async getDirectoryHandle() { return this; }, async getFileHandle() { return handle; }
      };
      window.showDirectoryPicker = async () => directory;
      window.confirm = () => true;
      const save = document.getElementById('interactive-save');
      const reload = document.getElementById('interactive-reload');
      const wait = async () => {
        while (save.disabled) await new Promise(resolve => setTimeout(resolve, 10));
      };
      save.click(); await wait();
      const conflict = !reload.hidden && writes === 0;
      reload.click(); await wait();
      const loaded = document.getElementById('interactive-size').value;
      save.click(); await wait();
      return { conflict, loaded, writes };
    })()`);
    assert.deepEqual(disk, { conflict: true, loaded: "61", writes: 1 });

    await send("Page.navigate", { url: base + "/local-admin/music-dashboard/index.html" });
    await until(() => evaluate('document.readyState === "complete" && typeof app !== "undefined" && Boolean(document.getElementById("playlist-import-file"))'));
    const stored = await evaluate(`(async () => {
      const input = document.getElementById('playlist-import-file');
      const transfer = new DataTransfer();
      const data = { version: 1, playlists: [{ name: 'Verifica locale', tracks: [] }] };
      transfer.items.add(new File([JSON.stringify(data)], 'playlist.json', { type: 'application/json' }));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
      for (let i = 0; i < 100 && !localStorage.getItem('dnd_playlists'); i++) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      return JSON.parse(localStorage.getItem('dnd_playlists'))?.at(-1)?.name;
    })()`);
    assert.equal(stored, "Verifica locale");

    await send("Page.navigate", { url: base + "/battlemap-editor/index.html" });
    await until(() => evaluate('Boolean(document.querySelector(".asset-card"))'));
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await until(() => evaluate('getComputedStyle(document.getElementById("inspector")).display === "none"'));
    const placed = await evaluate(`(async () => {
      const get = id => document.getElementById(id);
      const before = get('viewport').getBoundingClientRect().toJSON();
      const toggle = get('toggle-inspector');
      toggle.focus();
      toggle.click();
      const after = get('viewport').getBoundingClientRect().toJSON();
      document.querySelector('.asset-card').click();
      document.querySelectorAll('.variant-card')[1].click();
      const scale = get('asset-scale');
      scale.value = '125';
      scale.dispatchEvent(new Event('change', { bubbles: true }));
      get('close-inspector').click();
      const restoredFocus = document.activeElement === toggle && toggle.getAttribute('aria-expanded') === 'false';
      const canvas = get('battlemap');
      canvas.focus();
      for (const key of ['ArrowRight', 'Enter']) canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      const modified = !get('project-state').hidden;
      const saved = new Promise((resolve, reject) => {
        HTMLAnchorElement.prototype.click = function() { fetch(this.href).then(response => response.json()).then(resolve, reject); };
      });
      get('save-project').click();
      const project = await saved;
      const png = new Promise((resolve, reject) => {
        HTMLAnchorElement.prototype.click = function() {
          fetch(this.href).then(response => response.blob()).then(blob => resolve(blob.type), reject);
        };
      });
      const exportMenu = get('export-menu');
      exportMenu.open = true;
      get('export-png').click();
      return { boundsMatch: before.width === after.width && before.height === after.height,
        restoredFocus,
        fits: document.documentElement.scrollWidth === window.innerWidth,
        asset: project.objects[0].asset, scale: project.objects[0].scale, modified,
        png: await png, exportClosed: !exportMenu.open };
    })()`);
    assert.deepEqual(placed, { boundsMatch: true, restoredFocus: true, fits: true, asset: `${asset}#1`, scale: 125,
      modified: true, png: "image/png", exportClosed: true });
    await send("Page.reload");
    await until(() => evaluate('Boolean(document.querySelector(".recent-card"))'));
    assert.equal(await evaluate('document.querySelector(".recent-card").dataset.assetId'), `${asset}#1`);
    const restored = await evaluate(`(() => {
      document.getElementById('toggle-inspector').click();
      document.querySelector('.recent-card').click();
      const variant = document.querySelector('.variant-card[aria-pressed="true"]').title;
      document.querySelector('.tool[data-tool="terrain"]').click();
      return { variant, properties: !document.getElementById('properties-panel').hidden,
        terrain: !document.getElementById('terrain-bar').hidden };
    })()`);
    assert.deepEqual(restored, { variant: "Variante 2", properties: true, terrain: true });
  } finally {
    releaseCalendar();
    socket?.close();
    if (browser.exitCode === null && browser.signalCode === null) {
      const exited = once(browser, "exit");
      browser.kill();
      await exited;
    }
    await new Promise(done => server.close(done));
    if (dirname(resolve(profile)) !== resolve(tmpdir()) || !relative(tmpdir(), profile).startsWith("letherel-variants-")) {
      throw new Error("Percorso del profilo temporaneo non valido.");
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
