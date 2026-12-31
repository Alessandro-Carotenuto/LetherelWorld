import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../assets/js/viewport-geometry.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context);
const { zoomAround } = context.window.LetherelViewportGeometry;

test("zoom keeps the scene point under the cursor", () => {
  const view = { x: 30, y: -20, scale: 2 };
  const point = { x: 150, y: 80 };
  const next = zoomAround(view, 5, point);
  assert.equal((point.x - next.x) / next.scale, (point.x - view.x) / view.scale);
  assert.equal((point.y - next.y) / next.scale, (point.y - view.y) / view.scale);
  assert.equal(zoomAround(next, view.scale, point).x, view.x);
});
