import { DETAILS, LIGHT_RADIUS } from "./scene-data.js";
import { DEFAULT_WATER } from "./water-materials.js";

export const MAX_TILES = 200;
export const DRAW_SCALES = [75, 100, 125, 150, 175, 200];
export const drawingScale = object => object?.scale ?? 100;
export const DEFAULT_DEPTH = { enabled: false, direction: 55, length: 28, strength: 45, ambient: 35, contact: 0, occlusion: true };
export const LAYERS = {
  ground: "Ground Level",
  middle: "Middle Level",
  upper: "Upper Level",
  icon: "Icon Level",
  grid: "GRID",
};
const ART_LAYERS = ["ground", "middle", "upper", "icon"];
const MAX_COORDINATE = 1_000_000;
const DEFAULT_JOINS = { terrain: "off", linear: false, continuous: true };

export function newProject(height = 16, width = 24) {
  return {
    format: "letherel-battlemap",
    version: 1,
    bounds: { x: 0, y: 0, width, height },
    grid: { position: 1, color: "#302b24", opacity: 48, width: 1, style: "solid" },
    joins: { ...DEFAULT_JOINS },
    shadows: 40,
    visibility: Object.fromEntries(Object.keys(LAYERS).map(layer => [layer, true])),
    depth: { ...DEFAULT_DEPTH }, water: { ...DEFAULT_WATER }, terrainStrokes: [], exportSettings: null, objects: [],
    lights: [],
    details: [],
  };
}

export function layerOrder(gridPosition) {
  const layers = [...ART_LAYERS];
  layers.splice(gridPosition, 0, "grid");
  return layers;
}

export function resizeBounds(bounds, edge, dx, dy) {
  const { x, y, width, height } = bounds;
  const right = x + width;
  const bottom = y + height;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const left = edge.includes("w") ? clamp(x + dx, Math.max(-MAX_COORDINATE, right - MAX_TILES), right - 1) : x;
  const top = edge.includes("n") ? clamp(y + dy, Math.max(-MAX_COORDINATE, bottom - MAX_TILES), bottom - 1) : y;
  const endX = edge.includes("e") ? clamp(right + dx, x + 1, Math.min(MAX_COORDINATE, x + MAX_TILES)) : right;
  const endY = edge.includes("s") ? clamp(bottom + dy, y + 1, Math.min(MAX_COORDINATE, y + MAX_TILES)) : bottom;
  return { x: left, y: top, width: endX - left, height: endY - top };
}

export function contains(outer, inner) {
  return inner.x >= outer.x && inner.y >= outer.y
    && inner.x + inner.width <= outer.x + outer.width
    && inner.y + inner.height <= outer.y + outer.height;
}

export function intersects(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function* tilesBetween(start, end) {
  let { x, y } = start;
  const dx = Math.abs(end.x - x);
  const dy = -Math.abs(end.y - y);
  const stepX = Math.sign(end.x - x);
  const stepY = Math.sign(end.y - y);
  let error = dx + dy;
  while (true) {
    yield { x, y };
    if (x === end.x && y === end.y) return;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += stepX;
    }
    if (doubled <= dx) {
      error += dx;
      y += stepY;
    }
  }
}

export function chooseVariant(variants, baseline, chance, random = Math.random) {
  if (variants.length < 2 || chance <= 0 || random() * 100 >= chance) return baseline;
  const alternatives = variants.filter(variant => variant.id !== baseline.id);
  return alternatives[Math.floor(random() * alternatives.length)];
}

const isIntegerBetween = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const validSize = value => isIntegerBetween(value, 1, MAX_TILES);
const validCoordinate = value => isIntegerBetween(value, -MAX_COORDINATE, MAX_COORDINATE);
const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const validPoint = value => value && [value.x, value.y].every(axis => within(axis, -MAX_COORDINATE, MAX_COORDINATE));
const validRectangle = value => value && [value.x, value.y].every(validCoordinate)
  && [value.width, value.height].every(validSize)
  && [value.x + value.width, value.y + value.height].every(validCoordinate);
export const validObject = object => validRectangle(object) && ART_LAYERS.includes(object.layer)
  && typeof object.asset === "string" && Boolean(object.asset) && isIntegerBetween(object.turn, 0, 3)
  && (object.scale === undefined || within(object.scale, 25, 300))
  && (object.offsetX === undefined || within(object.offsetX, -.5, .5))
  && (object.offsetY === undefined || within(object.offsetY, -.5, .5))
  && (object.angle === undefined || within(object.angle, 0, 359.99))
  && (object.wall === undefined || typeof object.wall === "boolean")
  && (object.waterMode === undefined || ["auto", "on", "off"].includes(object.waterMode));
const validLight = light => validPoint(light) && typeof light.color === "string" && /^#[0-9a-f]{6}$/i.test(light.color)
  && within(light.radius, LIGHT_RADIUS.min, LIGHT_RADIUS.max) && isIntegerBetween(light.intensity, 0, 100);
const validDetail = detail => validPoint(detail) && typeof detail.kind === "string" && Object.hasOwn(DETAILS, detail.kind)
  && within(detail.size, .2, 3) && isIntegerBetween(detail.angle, 0, 359)
  && (detail.flip === undefined || typeof detail.flip === "boolean")
  && (detail.step === undefined || isIntegerBetween(detail.step, 0, 3))
  && (detail.opacity === undefined || within(detail.opacity, 0, 1));
const validStroke = stroke => stroke && (stroke.asset === null || typeof stroke.asset === "string" && Boolean(stroke.asset))
  && (stroke.shape === undefined || stroke.shape === "polygon")
  && within(stroke.radius, .25, 8) && within(stroke.hardness, 0, 100)
  && within(stroke.roughness, 0, 100) && within(stroke.opacity, 1, 100)
  && isIntegerBetween(stroke.seed, 0, 2147483647) && Array.isArray(stroke.points)
  && stroke.points.length >= (stroke.shape === "polygon" ? 3 : 1)
  && stroke.points.length <= 100000 && stroke.points.every(validPoint);
const validDepth = depth => depth && typeof depth.enabled === "boolean" && typeof depth.occlusion === "boolean"
  && within(depth.direction, 0, 359) && within(depth.length, 0, 100)
  && within(depth.strength, 0, 100) && within(depth.ambient, 0, 100)
  && within(depth.contact, 0, 100);
const validWater = water => water && typeof water.enabled === "boolean"
  && isIntegerBetween(water.immersion, 0, 100) && isIntegerBetween(water.ripples, 0, 100)
  && isIntegerBetween(water.clarity, 0, 100) && isIntegerBetween(water.flow, 0, 359);
const validExport = value => value === null || value && ["preview", "print", "vtt", "vtt-grid", "custom"].includes(value.preset)
  && (value.preset === "preview" || typeof value.include === "boolean"
    && typeof value.color === "string" && /^#[0-9a-f]{6}$/i.test(value.color)
    && isIntegerBetween(value.opacity, 0, 100) && within(value.width, .5, 12));

export function parseProject(text) {
  const data = JSON.parse(text);
  if (data?.format !== "letherel-battlemap" || data.version !== 1) {
    throw new Error("Formato progetto Battlemap Editor non riconosciuto.");
  }
  const { bounds, grid, visibility, objects } = data;
  const { shadows = 0, lights = [], details = [], terrainStrokes = [] } = data;
  const depth = data.depth === undefined ? { ...DEFAULT_DEPTH } : data.depth && { contact: 0, ...data.depth };
  if (data.water != null && (typeof data.water !== "object" || Array.isArray(data.water))) {
    throw new Error("Impostazioni dell’acqua non valide.");
  }
  const water = data.water === undefined ? { ...DEFAULT_WATER } : data.water === null ? null : { ...DEFAULT_WATER, ...data.water };
  const exportSettings = data.exportSettings ?? null;
  if (data.joins != null && (typeof data.joins !== "object" || Array.isArray(data.joins))) {
    throw new Error("Impostazioni dei raccordi non valide.");
  }
  const joins = { ...DEFAULT_JOINS, continuous: false, ...data.joins };
  if (!validRectangle(bounds)) throw new Error("Dimensioni o posizione della mappa non valide.");
  if (!grid || !isIntegerBetween(grid.position, 0, 4)
      || typeof grid.color !== "string" || !/^#[0-9a-f]{6}$/i.test(grid.color)
      || !isIntegerBetween(grid.opacity, 0, 100)
      || !isIntegerBetween(grid.width * 2, 1, 24) || typeof grid.width !== "number"
      || !["solid", "dash", "dot"].includes(grid.style)) {
    throw new Error("Impostazioni griglia non valide.");
  }
  if (!visibility || !Object.keys(LAYERS).every(layer => typeof visibility[layer] === "boolean")) {
    throw new Error("Visibilità dei livelli non valida.");
  }
  if (!isIntegerBetween(shadows, 0, 100)) throw new Error("Opacità delle ombre non valida.");
  if (!["off", "soft", "rock"].includes(joins.terrain) || typeof joins.linear !== "boolean"
      || typeof joins.continuous !== "boolean") {
    throw new Error("Impostazioni dei raccordi non valide.");
  }
  if (!Array.isArray(objects) || !objects.every(validObject)) {
    throw new Error("Il progetto contiene asset posati non validi.");
  }
  if (!Array.isArray(lights) || !lights.every(validLight)) throw new Error("Il progetto contiene luci non valide.");
  if (!Array.isArray(details) || !details.every(validDetail)) throw new Error("Il progetto contiene dettagli del suolo non validi.");
  if (!validDepth(depth) || !validWater(water) || !validExport(exportSettings) || !Array.isArray(terrainStrokes) || !terrainStrokes.every(validStroke)) {
    throw new Error("Impostazioni del terreno o delle ombre non valide.");
  }
  return { format: data.format, version: data.version, bounds, grid, joins, shadows, visibility, objects, lights, details, depth, water, terrainStrokes, exportSettings };
}
