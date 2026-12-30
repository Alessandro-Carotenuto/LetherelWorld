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
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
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
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".json": "application/json", ".png": "image/png", ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml" };
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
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
    "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
  { windowsHide: true, stdio: "ignore" });
  let socket;
  try {
    const port = await until(async () => (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
    let id = 0;
    const pending = new Map();
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      if (!message.id) return;
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const requestId = ++id;
      pending.set(requestId, { resolve, reject });
      socket.send(JSON.stringify({ id: requestId, method, params }));
    });
    const evaluate = async expression => {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
      return result.result.value;
    };
    await send("Page.navigate", { url: base + "/#rovere" });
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

    await send("Page.navigate", { url: base + "/local-admin/" });
    await until(() => evaluate(`Boolean(window.PlayerAdmin && document.querySelector("#player-form"))`));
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
  } finally {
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
