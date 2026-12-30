import { cellKey, unitCell } from "./map-tools.js";
import { contains, tilesBetween } from "./project.js";
import { detailMark, trackHeading } from "./scene-data.js";
import { randomSeed } from "./placement.js";

const anchor = detail => ({ x: Math.floor(detail.x), y: Math.floor(detail.y) });
const markKey = (kind, tile) => `${kind}:${cellKey(tile)}`;

export function detailStroke(details, kind, density, erase) {
  return {
    details: [...details], kind, density, erase, last: null, visited: new Set(), added: [],
    occupied: new Set(details.map(mark => markKey(mark.kind, anchor(mark)))),
    count: 0, heading: null,
  };
}

export function traceDetails(stroke, bounds, tile, random = Math.random) {
  const start = stroke.last || tile;
  const traveled = start.x !== tile.x || start.y !== tile.y;
  if (traveled && stroke.kind === "track" && !stroke.erase) {
    const angle = trackHeading(start, tile);
    if (stroke.heading === null) {
      for (const mark of stroke.added) mark.angle = angle;
    }
    stroke.heading = angle;
  }
  const visited = new Set();
  for (const point of tilesBetween(start, tile)) {
    const key = cellKey(point);
    if (!contains(bounds, unitCell(point)) || stroke.visited.has(key)) continue;
    stroke.visited.add(key);
    if (stroke.erase) {
      visited.add(key);
      continue;
    }
    const index = markKey(stroke.kind, point);
    if (stroke.occupied.has(index) || random() * 100 >= stroke.density) continue;
    const mark = detailMark(stroke.kind, point, stroke.heading ?? 0, random);
    stroke.details.push(mark);
    stroke.added.push(mark);
    stroke.occupied.add(index);
    stroke.count++;
  }
  if (visited.size) {
    const before = stroke.details.length;
    stroke.details = stroke.details.filter(mark => !visited.has(cellKey(anchor(mark))));
    stroke.count += before - stroke.details.length;
  }
  stroke.last = tile;
}

export function trackStroke(details, spacing, wear, seed) {
  return { details: [...details], kind: "track", erase: false, count: 0, added: [],
    spacing, wear, random: randomSeed(seed), previous: null, remaining: 0, step: 0 };
}

function addStep(stroke, bounds, point, heading) {
  const { random, step, wear } = stroke;
  const side = step % 2, radians = heading * Math.PI / 180;
  const offset = (side ? 1 : -1) * (.085 + random() * .025);
  const x = point.x + Math.cos(radians) * offset, y = point.y + Math.sin(radians) * offset;
  const age = Math.min(1, step / 14) * wear / 100;
  const mark = { kind: "track", x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100,
    size: Math.round((.40 + random() * .07) * 100) / 100,
    angle: ((Math.round(heading + (random() - .5) * 8) % 360) + 360) % 360,
    step: side + (random() < age * .8 ? 2 : 0), opacity: Math.round((1 - age * .82) * 100) / 100 };
  if (x >= bounds.x && y >= bounds.y && x < bounds.x + bounds.width && y < bounds.y + bounds.height) {
    stroke.details.push(mark); stroke.added.push(mark); stroke.count++;
  }
  stroke.step++;
}

export function traceTrack(stroke, bounds, point) {
  if (!stroke.previous) { stroke.previous = { ...point }; return; }
  const start = stroke.previous, dx = point.x - start.x, dy = point.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-6) return;
  const heading = (Math.atan2(dy, dx) * 180 / Math.PI + 450) % 360;
  let distance = stroke.remaining;
  while (distance <= length && stroke.step < 10000) {
    addStep(stroke, bounds, { x: start.x + dx * distance / length, y: start.y + dy * distance / length }, heading);
    distance += stroke.spacing;
  }
  stroke.remaining = distance - length;
  stroke.previous = { ...point };
}

export function finishTrack(stroke, bounds) {
  if (!stroke.step && stroke.previous) addStep(stroke, bounds, stroke.previous, 0);
}
