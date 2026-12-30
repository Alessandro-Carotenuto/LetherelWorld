import { cellKey, NEIGHBORS } from "./map-tools.js";
import { drawingScale } from "./project.js";
import { isWall } from "./walls.js";

const LIBRARY = "media/tavolo/mappe/battlemaps";
const WALL = `${LIBRARY}/asset-propri/elementi/mura-integre-varianti-2x2.png#`;
const KENNEY = `${LIBRARY}/fonti-esterne/kenney-scribble-dungeons/png`;
const PATH = `${KENNEY}/path.png#0`;
const CURVE = `${KENNEY}/path_curve.png#0`;
const CROSS = `${KENNEY}/path_crossing.png#0`;
const PATHS = new Set([PATH, CURVE, CROSS]);
const MASK_DIR = `${LIBRARY}/asset-propri/terreni/raccordi`;
const ALL = [0, 0, 1, 1];
const HALF = [[0, 0, 1, .5], [.5, 0, .5, 1], [0, .5, 1, .5], [0, 0, .5, 1]];
const WITHOUT = [[0, .23, 1, .77], [0, 0, .77, 1], [0, 0, 1, .77], [.23, 0, .77, 1]];

function linearFamily(asset) {
  if (asset.startsWith(WALL)) return "wall";
  return PATHS.has(asset) ? "path" : null;
}

export const supportsLinearJoins = asset => Boolean(linearFamily(asset));

function pathShape(sides) {
  if (sides.length >= 3) {
    const missing = NEIGHBORS.findIndex((_, side) => !sides.includes(side));
    return [{ asset: CROSS, turn: 0, clip: missing < 0 ? ALL : WITHOUT[missing] }];
  }
  if (sides.length === 2) {
    const adjacent = sides.find(side => sides.includes((side + 1) % 4));
    if (adjacent !== undefined) return [{ asset: CURVE, turn: (adjacent + 3) % 4, clip: ALL }];
  }
  return [{ asset: PATH, turn: sides[0] % 2, clip: ALL }];
}

function wallShape(sides) {
  if (sides.length === 1) return [{ asset: WALL + "0", turn: (sides[0] + 1) % 2, clip: ALL }];
  return sides.map(side => ({ asset: WALL + "0", turn: (side + 1) % 2, clip: HALF[side] }));
}

const cache = new WeakMap();
const emptyPlan = { terrain: new Map(), surface: new Map(), linear: new Map(), assets: new Set() };

export function joinPlan(project, families, objects, hasAsset) {
  const { joins, bounds, visibility } = project;
  if (!joins || joins.terrain === "off" && !joins.linear && !joins.continuous) return emptyPlan;
  const recent = cache.get(project.objects);
  if (recent?.bounds === bounds && recent?.visibility === visibility && recent?.joins === joins && recent?.families === families) {
    return recent.plan;
  }
  const plan = { terrain: new Map(), surface: new Map(), linear: new Map(), assets: new Set() };
  const layers = new Map();
  for (const object of objects) {
    if (object.width !== 1 || object.height !== 1 || drawingScale(object) !== 100) continue;
    if (!layers.has(object.layer)) layers.set(object.layer, { terrain: new Map(), linear: new Map(), turns: new Map() });
    const layer = layers.get(object.layer);
    const family = families?.get(object.asset);
    if ((joins.terrain !== "off" || joins.continuous) && family?.category === "Terreni e pavimenti") {
      if (!layer.turns.has(family.id)) layer.turns.set(family.id, object.turn);
      layer.terrain.set(cellKey(object), { object, family: family.id, turn: layer.turns.get(family.id) });
    }
    const kind = joins.linear && !isWall(object) && linearFamily(object.asset);
    if (kind) layer.linear.set(cellKey(object), { object, kind });
  }

  const mask = `${MASK_DIR}/bordo-${joins.terrain === "rock" ? "roccioso" : "morbido"}-4-raccordi.png#0`;
  for (const { terrain, linear } of layers.values()) {
    if (joins.continuous) {
      for (const { object } of terrain.values()) plan.surface.set(object, terrain);
    } else if (hasAsset(mask)) {
      for (const { object, family } of terrain.values()) {
        const blends = [];
        NEIGHBORS.forEach(([dx, dy], side) => {
          const adjacent = terrain.get(cellKey({ x: object.x + dx, y: object.y + dy }));
          // Blend on one side of each boundary. The family order keeps that side stable during edits.
          if (adjacent && adjacent.family < family) blends.push({ object: adjacent.object, mask, side });
        });
        if (blends.length) {
          plan.terrain.set(object, blends);
          plan.assets.add(mask);
        }
      }
    }

    for (const { object, kind } of linear.values()) {
      const sides = NEIGHBORS.map(([dx, dy], side) =>
        linear.get(cellKey({ x: object.x + dx, y: object.y + dy }))?.kind === kind ? side : -1).filter(side => side >= 0);
      if (!sides.length) continue;
      const shapes = kind === "wall" ? wallShape(sides) : pathShape(sides);
      if (!shapes.every(shape => hasAsset(shape.asset))) continue;
      plan.linear.set(object, shapes);
      shapes.forEach(shape => plan.assets.add(shape.asset));
    }
  }
  const count = plan.surface.size;
  plan.surfaceSize = count > 9000 ? 48 : count > 4000 ? 72 : count > 1800 ? 96 : 160;
  cache.set(project.objects, { bounds, visibility, joins, families, plan });
  return plan;
}
