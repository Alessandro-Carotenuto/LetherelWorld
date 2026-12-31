import { contains, intersects, layerOrder } from "./project.js";
import { angleOf, centerOf, freePose, hitObject, movePose, poseAt, poseBounds, toFree } from "./placement.js";

export const unitCell = ({ x, y }) => ({ x, y, width: 1, height: 1 });
export const cellKey = ({ x, y }) => `${x},${y}`;

export function tileRectangle(a, b) {
  return {
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x) + 1, height: Math.abs(a.y - b.y) + 1,
  };
}

export function clipRectangle(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

export function* rectangleTiles({ x, y, width, height }) {
  for (let row = y; row < y + height; row++) {
    for (let col = x; col < x + width; col++) yield { x: col, y: row };
  }
}

export function objectAt(project, tile, layers) {
  const cell = unitCell(tile);
  for (const layer of layers) {
    if (!project.visibility[layer]) continue;
    const index = project.objects.findLastIndex(object => object.layer === layer && contains(object, cell));
    if (index >= 0) return index;
  }
  return -1;
}

export function visibleLayerOrder(project) {
  return layerOrder(project.grid.position).filter(layer => layer !== "grid" && project.visibility[layer]).reverse();
}

export function objectsIn(project, area, layers) {
  const layerSet = new Set(layers);
  const result = [];
  project.objects.forEach((object, index) => {
    if (layerSet.has(object.layer) && project.visibility[object.layer]
        && intersects(area, freePose(object) ? poseBounds(object) : object)) result.push(index);
  });
  return result;
}

export function objectBounds(objects) {
  if (!objects.length) return null;
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity;
  for (const object of objects) {
    x = Math.min(x, object.x);
    y = Math.min(y, object.y);
    right = Math.max(right, object.x + object.width);
    bottom = Math.max(bottom, object.y + object.height);
  }
  return { x, y, width: right - x, height: bottom - y };
}

export function shiftObjects(objects, dx, dy) {
  return objects.map(object => movePose(object, dx, dy));
}

export function startSelectionDrag(project, selection, layers, point, { additive, freePlacement }) {
  const hit = hitObject(project, point, layers);
  if (additive || hit < 0) return { hit, additive };
  const indices = selection.includes(hit) ? selection : [hit];
  return { indices, origin: point, free: freePlacement || indices.some(i => freePose(project.objects[i])),
    shift: { x: 0, y: 0 } };
}

export function finishSelectionDrag(project, selection, layers, { start, selected }, tile) {
  if (selected.indices) {
    const { indices, shift: { x, y } } = selected;
    if (!x && !y) return { indices };
    return { indices, replacements: shiftObjects(indices.map(index => project.objects[index]), x, y) };
  }
  if (selected.additive && start.x === tile.x && start.y === tile.y) {
    if (selected.hit < 0) return null;
    return { indices: selection.includes(selected.hit)
      ? selection.filter(index => index !== selected.hit) : [...selection, selected.hit] };
  }
  const found = objectsIn(project, tileRectangle(start, tile), layers);
  return { indices: selected.additive ? [...selection, ...found] : found };
}

export function rotateObjects(objects, bounds) {
  if (objects.some(freePose)) {
    const cx = bounds.x + bounds.width / 2, cy = bounds.y + bounds.height / 2;
    return objects.map(object => {
      const p = centerOf(object);
      return poseAt(toFree(object), { x: cx - (p.y - cy), y: cy + (p.x - cx) }, angleOf(object) + 90);
    });
  }
  return objects.map(object => ({
    ...object,
    x: bounds.x + bounds.height - (object.y - bounds.y) - object.height,
    y: bounds.y + object.x - bounds.x,
    width: object.height,
    height: object.width,
    turn: (object.turn + 1) % 4,
  }));
}

export function visualBounds(objects) {
  return objectBounds(objects.map(object => freePose(object) ? poseBounds(object) : object));
}

export function indexCells(project, layer) {
  const cells = new Map();
  project.objects.forEach((object, index) => {
    if (object.layer !== layer) return;
    const area = clipRectangle(project.bounds, object);
    if (!area) return;
    for (const tile of rectangleTiles(area)) cells.set(cellKey(tile), { object, index });
  });
  return cells;
}

export const NEIGHBORS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export function floodTiles(bounds, seed, matches) {
  const found = [];
  const queue = [seed];
  const visited = new Set();
  for (let i = 0; i < queue.length; i++) {
    const tile = queue[i];
    if (!contains(bounds, unitCell(tile))) continue;
    const key = cellKey(tile);
    if (visited.has(key)) continue;
    visited.add(key);
    if (!matches(tile)) continue;
    found.push(tile);
    for (const [dx, dy] of NEIGHBORS) queue.push({ x: tile.x + dx, y: tile.y + dy });
  }
  return found;
}
