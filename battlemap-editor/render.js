import { drawingScale, intersects, layerOrder } from "./project.js";
import { joinPlan } from "./joins.js";
import { terrainPatch } from "./terrain-textures.js";
import { detailAsset } from "./scene-data.js";
import { drawDetails, drawLights, visibleDetails } from "./scene-effects.js";
import { angleOf, centerOf, freePose, poseBounds } from "./placement.js";
import { drawTerrainPaint, terrainVariants } from "./terrain-paint.js";
import { drawWall, ROCK_TEXTURE, wallGroups } from "./walls.js";
import { drawCastShadow, lightBlockers } from "./depth-effects.js";
import { drawContact, sinksIntoGround } from "./ground-contact.js";
import { drawWetObject, waterMask } from "./water-effects.js";
import { waterEffectApplies } from "./water-materials.js";

const PAPER = "#ded4bc";
const FLAT_CATEGORIES = new Set(["Terreni e pavimenti", "Raccordi e sentieri", "Dettagli del suolo"]);
const FLAT_ASSET = /\/lights\/|\/(?:sfiati-|pozze-|ruscello-|alghe-|rune-incise-|sigilli-magici-|circoli-magici-|forest-light-|(?:floor_)?puddle\.|water\.)/i;

function openImage(url) {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image);
}

function trimAlpha(image, rect) {
  const canvas = document.createElement("canvas");
  canvas.width = rect.w;
  canvas.height = rect.h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  const { data } = ctx.getImageData(0, 0, rect.w, rect.h);
  let left = rect.w, top = rect.h, right = -1, bottom = -1;
  for (let y = 0; y < rect.h; y++) {
    for (let x = 0; x < rect.w; x++) {
      if (data[(y * rect.w + x) * 4 + 3] < 16) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return rect;
  left = Math.max(0, left - 3);
  top = Math.max(0, top - 3);
  right = Math.min(rect.w - 1, right + 3);
  bottom = Math.min(rect.h - 1, bottom + 3);
  return { x: rect.x + left, y: rect.y + top, w: right - left + 1, h: bottom - top + 1 };
}

export function artworkCache(onChange) {
  const sources = new Map();
  const artwork = new Map();

  function load(variant) {
    if (artwork.has(variant.id)) return artwork.get(variant.id).ready;
    if (!sources.has(variant.url)) sources.set(variant.url, openImage(variant.url));
    const state = {};
    state.ready = sources.get(variant.url).then(image => {
      const [x, y, w, h] = variant.crop;
      const left = Math.round(x * image.naturalWidth);
      const top = Math.round(y * image.naturalHeight);
      const rect = {
        x: left, y: top,
        w: Math.round((x + w) * image.naturalWidth) - left,
        h: Math.round((y + h) * image.naturalHeight) - top,
      };
      state.image = image;
      state.rect = variant.trim ? trimAlpha(image, rect) : rect;
      return state;
    }).catch(() => null).finally(onChange);
    artwork.set(variant.id, state);
    return state.ready;
  }

  function get(variant) {
    if (!variant) return null;
    if (!artwork.has(variant.id)) load(variant);
    const state = artwork.get(variant.id);
    return state.rect ? state : null;
  }

  return { load, get };
}

function castsContactShadow(object, catalog) {
  return (object.layer === "middle" || object.layer === "upper")
    && !FLAT_CATEGORIES.has(catalog?.byAsset.get(object.asset)?.category)
    && !FLAT_ASSET.test(object.asset);
}

function drawObject(ctx, object, art, shadowOpacity = 0) {
  if (!art) return;
  const { image, rect } = art;
  const sideways = !freePose(object) && object.turn % 2 !== 0;
  const fitWidth = sideways ? object.height : object.width;
  const fitHeight = sideways ? object.width : object.height;
  const scale = Math.min(fitWidth / rect.w, fitHeight / rect.h) * drawingScale(object) / 100;
  const width = rect.w * scale;
  const height = rect.h * scale;
  ctx.save();
  if (shadowOpacity) {
    // Canvas shadow dimensions are in device pixels, regardless of the transform.
    const { a, b } = ctx.getTransform();
    const tile = Math.hypot(a, b);
    ctx.shadowColor = `rgba(8, 14, 22, ${shadowOpacity / 100})`;
    ctx.shadowBlur = tile * .14;
    ctx.shadowOffsetX = tile * .045;
    ctx.shadowOffsetY = tile * .07;
  }
  const center = centerOf(object);
  ctx.translate(center.x, center.y);
  ctx.rotate(angleOf(object) * Math.PI / 180);
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, -width / 2, -height / 2, width, height);
  ctx.restore();
}

const blends = new Map();

function terrainOverlay({ object, mask, side }, getArt) {
  const texture = getArt(object.asset);
  const alpha = getArt(mask);
  if (!texture || !alpha) return null;
  const key = JSON.stringify([object.asset, object.turn, mask, side]);
  if (blends.has(key)) return blends.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext("2d");
  ctx.scale(canvas.width, canvas.height);
  drawObject(ctx, { ...object, x: 0, y: 0 }, texture);
  ctx.globalCompositeOperation = "destination-in";
  ctx.translate(.5, .5);
  ctx.rotate(side * Math.PI / 2);
  ctx.translate(-.5, -.5);
  const { image, rect } = alpha;
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, -.01, -.01, 1.02, .55);
  if (blends.size >= 160) blends.delete(blends.keys().next().value);
  blends.set(key, canvas);
  return canvas;
}

function drawJoinedObject(ctx, object, getArt, plan, mode, shadowOpacity, water, waterSettings, contact) {
  const surface = plan.surface.get(object);
  if (surface) {
    const patch = terrainPatch(object, surface, mode, plan.surfaceSize, getArt);
    if (patch) {
      ctx.drawImage(patch, object.x, object.y, 1, 1);
      return;
    }
  }
  const shapes = plan.linear.get(object);
  if (shapes && shapes.every(shape => getArt(shape.asset))) {
    for (const shape of shapes) {
      ctx.save();
      const [x, y, width, height] = shape.clip;
      ctx.beginPath();
      ctx.rect(object.x + x, object.y + y, width, height);
      ctx.clip();
      drawObject(ctx, { ...object, turn: shape.turn }, getArt(shape.asset));
      ctx.restore();
    }
  } else if (!water || !drawWetObject(ctx, object, getArt(object.asset), water, waterSettings, drawObject)) {
    let art = getArt(object.asset);
    if (art && contact) art = drawContact(ctx, object, art, contact);
    drawObject(ctx, object, art, shadowOpacity);
  }

  for (const blend of plan.terrain.get(object) || []) {
    const overlay = terrainOverlay(blend, getArt);
    if (overlay) ctx.drawImage(overlay, object.x, object.y, 1, 1);
  }
}

function drawGrid(ctx, bounds, grid) {
  const width = grid.width / 48;
  ctx.save();
  ctx.strokeStyle = grid.color;
  ctx.globalAlpha = grid.opacity / 100;
  ctx.lineWidth = width;
  if (grid.style === "dash") ctx.setLineDash([5 * width, 3 * width]);
  if (grid.style === "dot") {
    ctx.lineCap = "round";
    ctx.setLineDash([0, 3 * width]);
  }
  ctx.beginPath();
  for (let x = bounds.x; x <= bounds.x + bounds.width; x++) {
    ctx.moveTo(x, bounds.y);
    ctx.lineTo(x, bounds.y + bounds.height);
  }
  for (let y = bounds.y; y <= bounds.y + bounds.height; y++) {
    ctx.moveTo(bounds.x, y);
    ctx.lineTo(bounds.x + bounds.width, y);
  }
  ctx.stroke();
  ctx.restore();
}

export function visibleObjects(project) {
  return project.objects.filter(object => project.visibility[object.layer]
    && intersects(project.bounds, freePose(object) ? poseBounds(object) : object));
}

export function mapArtIds(project, catalog) {
  const objects = visibleObjects(project);
  const plan = joinPlan(project, catalog?.byAsset, objects, id => catalog?.variants.has(id));
  const groups = wallGroups(project, objects);
  return new Set([
    ...objects.map(object => object.asset), ...plan.assets,
    ...visibleDetails(project).map(mark => detailAsset(mark.kind, mark.step)),
    ...project.terrainStrokes.filter(stroke => stroke.asset && project.visibility.ground)
      .flatMap(stroke => terrainVariants(stroke.asset)),
    ...(groups.length ? [ROCK_TEXTURE] : []),
  ]);
}

export function drawMap(ctx, project, getArt, ghosts = [], catalog = null, viewBounds = null) {
  const { bounds } = project;
  const objects = visibleObjects(project);
  const plan = joinPlan(project, catalog?.byAsset, objects, id => catalog?.variants.has(id));
  const groups = wallGroups(project, objects);
  const wallFor = new Map(groups.flatMap(group => group.nodes.map(node => [node, group])));
  const drawnWalls = new Set();
  const blockers = project.depth?.enabled && project.depth.occlusion ? lightBlockers(groups, objects) : [];
  const wetCandidates = new Set(objects.filter(object => object.layer !== "ground"
    && waterEffectApplies(object, catalog?.byAsset.get(object.asset))));
  const grounded = project.depth?.enabled && project.depth.contact > 0;
  const water = wetCandidates.size || grounded ? waterMask(project, catalog, getArt, drawObject) : null;
  ctx.save();
  ctx.beginPath();
  ctx.rect(bounds.x, bounds.y, bounds.width, bounds.height);
  ctx.clip();
  ctx.fillStyle = PAPER;
  ctx.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
  for (const layer of layerOrder(project.grid.position)) {
    if (layer === "icon") drawLights(ctx, project.lights, viewBounds ?? bounds, blockers);
    if (!project.visibility[layer]) continue;
    if (layer === "grid") {
      drawGrid(ctx, bounds, project.grid);
      continue;
    }
    if (project.depth?.enabled) for (const object of objects) {
      if (object.layer === layer && !wallFor.has(object) && castsContactShadow(object, catalog)) {
        drawCastShadow(ctx, object, getArt(object.asset), project.depth);
      }
    }
    for (const object of objects) {
      if (object.layer !== layer) continue;
      const wall = wallFor.get(object);
      if (wall) {
        if (!drawnWalls.has(wall)) drawWall(ctx, wall, getArt, project.depth, project.shadows);
        drawnWalls.add(wall);
        continue;
      }
      if (viewBounds && plan.surface.has(object) && !intersects(viewBounds, object)) continue;
      const shade = project.shadows && castsContactShadow(object, catalog)
        ? (project.depth?.enabled ? project.depth.ambient : project.shadows) : 0;
      const contact = grounded && castsContactShadow(object, catalog)
        ? { amount: project.depth.contact, sinks: sinksIntoGround(object, catalog?.byAsset.get(object.asset)),
          water, direction: project.depth.direction } : null;
      drawJoinedObject(ctx, object, getArt, plan, project.joins?.terrain, shade,
        wetCandidates.has(object) ? water : null, project.water, contact);
    }
    if (layer === "ground") {
      drawTerrainPaint(ctx, project, getArt);
      drawDetails(ctx, visibleDetails(project, viewBounds ?? bounds), getArt);
    }
    ctx.globalAlpha = .65;
    for (const ghost of ghosts) {
      if (ghost.layer === layer) {
        const shade = project.shadows && castsContactShadow(ghost, catalog) ? project.shadows : 0;
        drawObject(ctx, ghost, getArt(ghost.asset), shade);
      }
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
