import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

const [edge, url, profile] = process.argv.slice(2);
const browser = spawn(edge, [
  "--headless=new", "--disable-gpu", "--disable-background-networking", "--no-first-run",
  "--no-default-browser-check", "--window-size=1600,1000", "--remote-debugging-port=0",
  `--user-data-dir=${profile}`, url
], { windowsHide: true, stdio: "ignore" });
const input = createInterface({ input: process.stdin });
const pending = new Map();
let socket;

function respond(message) {
  process.stdout.write(JSON.stringify(message) + "\n");
}

function fail(error) {
  for (const [id, timer] of pending) {
    clearTimeout(timer);
    respond({ id, error: String(error) });
  }
  pending.clear();
}

async function connect() {
  let port;
  for (let attempt = 0; attempt < 160; attempt++) {
    try {
      port = (await readFile(profile + "/DevToolsActivePort", "utf8")).split("\n")[0];
      break;
    } catch {
      await delay(250);
    }
  }
  if (!port) throw new Error("Edge did not start");
  let page;
  for (let attempt = 0; attempt < 80 && !page; attempt++) {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    page = targets.find(target => target.type === "page" && target.url.includes("battlemap-editor"));
    if (!page) await delay(250);
  }
  if (!page) throw new Error("Battlemap Editor page not found");
  socket = new WebSocket(page.webSocketDebuggerUrl);
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (!pending.has(message.id)) return;
    clearTimeout(pending.get(message.id));
    pending.delete(message.id);
    respond(message);
  };
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  socket.onclose = () => fail("DevTools connection closed");
}

try {
  const ready = connect();
  for await (const line of input) {
    const message = JSON.parse(line);
    const timer = setTimeout(() => {
      pending.delete(message.id);
      respond({ id: message.id, error: "DevTools request timed out" });
    }, 180000);
    pending.set(message.id, timer);
    try {
      await ready;
      socket.send(line);
    } catch (error) {
      fail(error);
    }
  }
} finally {
  socket?.close();
  browser.kill();
}
