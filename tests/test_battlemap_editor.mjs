import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { newProject, parseProject, validObject } from "../battlemap-editor/project.js";
import { angleOf, centerOf, fitsMap, hitPose, movePose, poseAt, poseBounds, randomSeed,
  scatterAt, strokePoints, toFree } from "../battlemap-editor/placement.js";
import { trackStroke, traceTrack, finishTrack } from "../battlemap-editor/detail-brush.js";
import { wallGroups } from "../battlemap-editor/walls.js";
import { EXPORT_GRIDS, exportScene } from "../battlemap-editor/export-presets.js";
import { DEFAULT_WATER, isWaterAsset, waterEffectApplies } from "../battlemap-editor/water-materials.js";
import { contactWeight, sinksIntoGround } from "../battlemap-editor/ground-contact.js";
import { shoreDepth } from "../battlemap-editor/water-depth.js";
import { rippleArcs } from "../battlemap-editor/water-ripples.js";
import { createProjectHistory } from "../battlemap-editor/project-history.js";
import { finishSelectionDrag, startSelectionDrag } from "../battlemap-editor/map-tools.js";

const object = { x: 2, y: 3, width: 1, height: 1, turn: 0, layer: "middle", asset: "rock" };

test("water integration recognizes water and excludes ice and shores", () => {
  for (const asset of ["terreni/acqua-bassa-varianti-2x2.png#0", "textures/river.png#0", "puddle.png#1"]) {
    assert.ok(isWaterAsset(asset), asset);
  }
  for (const asset of ["ghiaccio-acqua.png#0", "fango-umido.png#0", "river-shore.png#0", "rocce.png#0"]) {
    assert.ok(!isWaterAsset(asset), asset);
  }
  const rocks = { category: "Rocce e minerali" };
  assert.ok(waterEffectApplies(object, rocks));
  assert.ok(!waterEffectApplies({ ...object, waterMode: "off" }, rocks));
  assert.ok(waterEffectApplies({ ...object, waterMode: "on" }, null));
  assert.ok(!waterEffectApplies(object, { category: "Arredi e contenitori" }));
});

test("water settings and object overrides survive project round trips", () => {
  const p = newProject();
  delete p.water;
  assert.deepEqual(parseProject(JSON.stringify(p)).water, DEFAULT_WATER);
  p.water = { enabled: false, immersion: 78, ripples: 20, clarity: 80, flow: 90 };
  p.objects = [{ ...object, waterMode: "off" }];
  const loaded = parseProject(JSON.stringify(p));
  assert.deepEqual(loaded.water, p.water);
  assert.equal(loaded.objects[0].waterMode, "off");
  assert.deepEqual(parseProject(JSON.stringify({ ...p, water: { enabled: true, immersion: 40, ripples: 30 } })).water,
    { ...DEFAULT_WATER, immersion: 40, ripples: 30 });
  assert.throws(() => parseProject(JSON.stringify({ ...p, water: { ...p.water, ripples: 101 } })));
  assert.throws(() => parseProject(JSON.stringify({ ...p, water: { ...p.water, flow: 360 } })));
  assert.throws(() => parseProject(JSON.stringify({ ...p, objects: [{ ...object, waterMode: "invalid" }] })));
});

test("shore depth rises away from land and preserves water coverage", () => {
  const pixels = new Uint8ClampedArray(7 * 4);
  for (let x = 1; x < 7; x++) pixels[x * 4 + 3] = 255;
  pixels[6 * 4 + 3] = 128;
  const depth = shoreDepth(pixels, 7, 1, 4);
  assert.equal(depth[3], 0);
  assert.ok(depth[7] < depth[11] && depth[11] < depth[15]);
  assert.ok(depth[27] <= 128);
  const allWater = new Uint8ClampedArray(4 * 4).fill(255);
  assert.equal(shoreDepth(allWater, 2, 2, 4)[3], 255);
});

test("ripples have stable tapered segments and drift with the current", () => {
  const center = { x: 4.2, y: 7.1 };
  const east = rippleArcs(center, .25, .12, 0, 0);
  const west = rippleArcs(center, .25, .12, 0, 180);
  assert.deepEqual(east, rippleArcs(center, .25, .12, 0, 0));
  assert.equal(east.length, 12);
  assert.ok(east.every(a => a.end > a.start && a.width > 0 && a.gain > 0));
  assert.ok(east[0].cx > center.x && west[0].cx < center.x);
  assert.ok(east[8].rx > east[4].rx && east[4].rx > east[0].rx);
});

test("older projects retain their contents and acquire optional settings", async () => {
  const json = await readFile(new URL("../output/battlemaps/garisid-caverna-ghiacciata-sala-del-bivacco-v4.json", import.meta.url), "utf8").catch(() => null);
  const p = parseProject(json || JSON.stringify(newProject()));
  assert.deepEqual(p.terrainStrokes, []);
  assert.equal(p.depth.enabled, false);
  assert.equal(p.exportSettings, null);
});

test("ground contact stays off in older projects and survives round trips", () => {
  const old = newProject();
  delete old.depth.contact;
  assert.equal(parseProject(JSON.stringify(old)).depth.contact, 0);
  const next = newProject();
  next.depth = { ...next.depth, enabled: true, contact: 80 };
  assert.equal(parseProject(JSON.stringify(next)).depth.contact, 80);
  assert.throws(() => parseProject(JSON.stringify({ ...next, depth: { ...next.depth, contact: 101 } })));
  assert.ok(contactWeight(.2) < contactWeight(.6) && contactWeight(.6) < contactWeight(2));
  assert.equal(contactWeight(2), 1);
  assert.ok(sinksIntoGround(object, { category: "Rocce e minerali" }));
  assert.ok(sinksIntoGround({ asset: "elementi/tronchi-caduti-varianti-2x2.png#0" }));
  assert.ok(!sinksIntoGround({ asset: "elementi/ponticelli-varianti-2x2.png#0" }, { category: "Muri e strutture" }));
});

test("free poses retain their position and support rotated hit testing", () => {
  const p = poseAt(object, { x: 4.2, y: 4.4 }, 45);
  assert.ok(validObject(p));
  assert.deepEqual(centerOf(p), { x: 4.2, y: 4.4 });
  assert.equal(angleOf(p), 45);
  assert.ok(hitPose(p, centerOf(p)));
  assert.ok(!hitPose(p, { x: 5.2, y: 4.4 }));
  assert.ok(fitsMap(newProject(10, 10).bounds, p));
  assert.ok(!fitsMap(newProject(10, 10).bounds, poseAt(object, { x: .1, y: .1 }, 45)));
  const moved = movePose(p, .2, -.1);
  assert.ok(Math.abs(centerOf(moved).x - 4.4) < 1e-8);
});

test("rotated rectangular tiles keep their footprint when made free", () => {
  const p = { ...object, width: 2, height: 1, turn: 1 };
  const q = toFree(p);
  assert.deepEqual(centerOf(q), centerOf(p));
  assert.ok(Math.abs(poseBounds(q).width - 2) < 1e-8);
  assert.ok(Math.abs(poseBounds(q).height - 1) < 1e-8);
});

test("brush sampling is independent of pointer event spacing", () => {
  const points = [];
  strokePoints(points, { x: 0, y: 0 }, .25);
  strokePoints(points, { x: .1, y: 0 }, .25);
  strokePoints(points, { x: 1, y: 0 }, .25);
  assert.equal(points.length, 5);
  assert.deepEqual(points.at(-1), { x: 1, y: 0 });
});

test("tracks alternate feet, follow turns and fade", () => {
  const bounds = newProject(20, 20).bounds, stroke = trackStroke([], .5, 80, 10);
  for (const point of [{ x: 2, y: 2 }, { x: 8, y: 2 }, { x: 8, y: 6 }]) traceTrack(stroke, bounds, point);
  finishTrack(stroke, bounds);
  assert.ok(stroke.count >= 19);
  assert.equal(stroke.details[0].step % 2, 0);
  assert.equal(stroke.details[1].step % 2, 1);
  assert.ok(stroke.details.at(-1).opacity < stroke.details[0].opacity);
  assert.ok(stroke.details.at(-1).angle !== stroke.details[0].angle);
});

test("scatter respects spacing and map boundaries", () => {
  const bounds = newProject(10, 10).bounds;
  const draft = { settings: { radius: 1.5, count: 8, spacing: .5, minScale: 50, maxScale: 100, rotate: true },
    random: randomSeed(42), objects: [], centers: [], assets: ["rock"], base: object, limit: 100 };
  for (let i = 0; i < 10; i++) scatterAt(draft, { x: 1, y: 1 }, bounds);
  assert.ok(draft.objects.length > 1);
  assert.ok(draft.objects.every(p => fitsMap(bounds, p)));
  for (let i = 0; i < draft.centers.length; i++) for (let j = 0; j < i; j++) {
    assert.ok(Math.hypot(draft.centers[i].x - draft.centers[j].x, draft.centers[i].y - draft.centers[j].y) >= .5);
  }
});

test("wall joins include corners and branches", () => {
  const p = newProject();
  p.joins.linear = true;
  p.objects = [[2, 2], [3, 2], [4, 2], [3, 3], [9, 9]].map(([x, y]) => ({ ...object, x, y, wall: true }));
  const groups = wallGroups(p, p.objects);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].nodes.length, 4);
  assert.equal(groups[0].edges.length, 3);
});

test("export presets leave the preview grid untouched", () => {
  const p = newProject(), scene = exportScene(p, EXPORT_GRIDS.vtt);
  assert.equal(scene.visibility.grid, false);
  assert.equal(p.visibility.grid, true);
  assert.notEqual(exportScene(p, EXPORT_GRIDS.print).grid.opacity, p.grid.opacity);
  const saved = { ...p, exportSettings: { preset: "print", ...EXPORT_GRIDS.print } };
  assert.deepEqual(parseProject(JSON.stringify(saved)).exportSettings, saved.exportSettings);
});
test("undo and redo restore a moved selection's project and clear redo after a new edit", () => {
  const history = createProjectHistory(2);
  const initial = { ...newProject(), objects: [object] };
  const layers = ["middle"];
  const start = { x: object.x, y: object.y };
  const selected = startSelectionDrag(initial, [], layers, { x: start.x + .5, y: start.y + .5 }, {});
  selected.shift = { x: 3, y: 0 };
  const { indices, replacements } = finishSelectionDrag(initial, [], layers, { start, selected }, { x: start.x + 3, y: start.y });
  assert.deepEqual(indices, [0]);
  assert.equal(replacements[0].x, object.x + 3);
  const moved = { ...initial, objects: replacements };
  history.record(initial);
  assert.equal(history.undo(moved), initial);
  assert.equal(history.redo(initial), moved);
  assert.equal(history.undo(moved), initial);
  history.record(initial);
  assert.equal(history.canRedo, false);
});
