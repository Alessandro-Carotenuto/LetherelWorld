import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const window = {};
vm.runInNewContext(await readFile(new URL("../battlemap-printer/layout.js", import.meta.url), "utf8"), { window });
const { minimumPages, pageRegion } = window.LetherelPrinterLayout;

test("printer preserves inch scale across orientations and leaves extra pages blank", () => {
  const portrait = { tileWidth: 8, tileHeight: 11 };
  const landscape = { tileWidth: 11, tileHeight: 8 };
  const page = { realWidth: 16, realHeight: 11, pixelsPerInchX: 192, pixelsPerInchY: 192,
    image: { naturalWidth: 3072, naturalHeight: 2112 } };
  assert.equal(minimumPages({ width: 16, height: 11 }, portrait).rows, 1);
  assert.equal(minimumPages({ width: 16, height: 11 }, landscape).rows, 2);
  const edge = pageRegion(page, 1, 1, landscape);
  assert.equal(edge.sourceWidth, 5 * 192);
  assert.equal(edge.sourceHeight, 3 * 192);
  assert.equal(edge.width, 5);
  assert.equal(edge.height, 3);
  assert.equal(pageRegion(page, 2, 0, portrait), null);
});
