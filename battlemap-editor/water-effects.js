import { poseBounds } from "./placement.js";
import { terrainLayers } from "./terrain-paint.js";
import { isWaterAsset } from "./water-materials.js";
import { shoreDepth } from "./water-depth.js";
import { drawRippleArcs } from "./water-ripples.js";

const masks = new WeakMap();
const effects = new WeakMap();
let lastMask = null;

function canvas(width, height) {
  const image = document.createElement("canvas");
  image.width = Math.max(1, Math.ceil(width));
  image.height = Math.max(1, Math.ceil(height));
  return image;
}

function paintMask(ctx, mask) {
  const b = mask.bounds;
  ctx.drawImage(mask.image, b.x, b.y, b.width, b.height);
}

// Ground tiles are drawn first, then painted terrain. Use their alpha to follow
// the actual shoreline, including soft brush edges and erased areas.
export function waterMask(project, catalog, getArt, drawGround) {
  if (!project.water?.enabled || !project.visibility.ground) return null;
  const { objects, bounds, terrainStrokes } = project;
  const previous = masks.get(objects);
  if (previous?.bounds === bounds && previous.strokes === terrainStrokes && previous.catalog === catalog) return previous.mask;
  const ground = objects.filter(o => o.layer === "ground" &&
    (isWaterAsset(o.asset) || catalog?.byAsset.get(o.asset)?.category === "Terreni e pavimenti"));
  if (lastMask?.bounds === bounds && lastMask.strokes === terrainStrokes && lastMask.catalog === catalog
      && lastMask.ground.length === ground.length && ground.every((object, i) => object === lastMask.ground[i])) {
    return lastMask.mask;
  }
  if (!ground.some(o => isWaterAsset(o.asset)) && !terrainStrokes.some(s => s.asset && isWaterAsset(s.asset))) return null;
  const layers = terrainLayers(project, getArt);
  if (terrainStrokes.length && !layers) return null;
  if (ground.some(o => !getArt(o.asset))) return null;
  const size = Math.max(1, Math.floor(Math.min(96, 4096 / Math.max(bounds.width, bounds.height),
    Math.sqrt(8_000_000 / (bounds.width * bounds.height)))));
  const image = canvas(bounds.width * size, bounds.height * size), ctx = image.getContext("2d", { willReadFrequently: true });
  ctx.setTransform(size, 0, 0, size, -bounds.x * size, -bounds.y * size);
  for (const object of ground) {
    ctx.globalCompositeOperation = isWaterAsset(object.asset) ? "source-over" : "destination-out";
    drawGround(ctx, object, getArt(object.asset));
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (layers) {
    ctx.globalCompositeOperation = "destination-out";
    ctx.drawImage(layers.image, 0, 0, image.width, image.height);
    ctx.globalCompositeOperation = "source-over";
    if (layers.water) ctx.drawImage(layers.water, 0, 0, image.width, image.height);
  }
  const depth = canvas(image.width, image.height), dc = depth.getContext("2d");
  const pixels = ctx.getImageData(0, 0, image.width, image.height);
  const field = dc.createImageData(image.width, image.height);
  shoreDepth(pixels.data, image.width, image.height, size, field.data);
  dc.putImageData(field, 0, 0);
  const mask = { image, depth, bounds };
  lastMask = { bounds, strokes: terrainStrokes, catalog, ground, mask };
  masks.set(objects, lastMask);
  return mask;
}

function copy(image) {
  const result = canvas(image.width, image.height);
  result.getContext("2d").drawImage(image, 0, 0);
  return result;
}

function silhouette(image, color) {
  const result = copy(image), ctx = result.getContext("2d");
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, result.width, result.height);
  return result;
}

function waterline(depth, area, size, bounds) {
  const { width: w, height: h } = depth;
  const strip = canvas(1, h * 2), sc = strip.getContext("2d");
  const top = (bounds.y - area.y) * size + h * .25;
  const gradient = sc.createLinearGradient(0, top, 0, top + bounds.height * size);
  for (const [stop, alpha] of [[0, 0], [.28, .10], [.62, .68], [1, 1]]) {
    gradient.addColorStop(stop, `rgba(255,255,255,${alpha})`);
  }
  sc.fillStyle = gradient;
  sc.fillRect(0, 0, 1, strip.height);
  const result = copy(depth), ctx = result.getContext("2d");
  const waves = canvas(w, h), wc = waves.getContext("2d");
  for (let x = 0; x < w; x += 3) {
    const worldX = area.x + x / size;
    const shift = size * (.022 * Math.sin(worldX * 13.1) + .011 * Math.sin(worldX * 27.3 + .8));
    wc.drawImage(strip, 0, 0, 1, strip.height, x, -h * .25 + shift, 3, strip.height);
  }
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(waves, 0, 0);
  return result;
}

function refractedWater(water, area, size, flow) {
  const result = canvas(water.width, water.height), ctx = result.getContext("2d");
  const direction = flow * Math.PI / 180;
  for (let y = 0; y < water.height; y += 4) {
    const h = Math.min(4, water.height - y);
    const worldY = area.y + y / size, worldX = area.x + area.width / 2;
    const phase = (worldY * Math.cos(direction) - worldX * Math.sin(direction)) * 24;
    const dx = size * (.015 * Math.sin(phase) + .008 * Math.sin(phase * 1.7 + 1));
    const dy = size * .007 * Math.cos(phase * .73);
    ctx.drawImage(water, 0, y, water.width, h, dx, y + dy, water.width, h);
  }
  return result;
}

function currentRipples(rock, water, object, art, area, size, settings) {
  const raw = canvas(rock.width, rock.height), ctx = raw.getContext("2d");
  ctx.save();
  ctx.setTransform(size, 0, 0, size, -area.x * size, -area.y * size);
  drawRippleArcs(ctx, object, art, settings.flow, settings.ripples);
  ctx.restore();
  const result = canvas(rock.width, rock.height), out = result.getContext("2d");
  out.filter = `blur(${Math.max(.5, size * .004)}px)`;
  out.drawImage(raw, 0, 0);
  out.filter = "none";
  out.globalCompositeOperation = "destination-out";
  out.drawImage(rock, 0, 0);
  out.globalCompositeOperation = "destination-in";
  out.drawImage(water, 0, 0);
  return result;
}

// Return false for dry objects so the normal renderer can retain its shadows.
export function drawWetObject(ctx, object, art, mask, settings, drawObject) {
  if (!art || !mask) return false;
  const transform = ctx.getTransform(), zoom = Math.hypot(transform.a, transform.b);
  const resolution = zoom <= 192 ? 192 : zoom <= 384 ? 384 : 768;
  const cached = effects.get(object);
  if (cached?.mask === mask && cached.art === art && cached.settings === settings && cached.resolution === resolution) {
    if (!cached.image) return false;
    ctx.drawImage(cached.image, cached.area.x, cached.area.y, cached.area.width, cached.area.height);
    return true;
  }
  const b = poseBounds(object), pad = .44;
  const area = { x: b.x - pad, y: b.y - pad, width: b.width + pad * 2, height: b.height + pad * 2 };
  const size = Math.min(resolution, 1536 / Math.max(area.width, area.height),
    Math.sqrt(1_500_000 / (area.width * area.height)));
  const w = Math.ceil(area.width * size), h = Math.ceil(area.height * size);
  const water = canvas(w, h), wc = water.getContext("2d");
  wc.setTransform(size, 0, 0, size, -area.x * size, -area.y * size);
  paintMask(wc, mask);
  wc.resetTransform();
  const rock = canvas(w, h), rc = rock.getContext("2d");
  rc.setTransform(size, 0, 0, size, -area.x * size, -area.y * size);
  drawObject(rc, object, art);
  rc.resetTransform();
  // A bounding box can touch water while the visible rock remains on land.
  const overlap = canvas(64, 64), oc = overlap.getContext("2d", { willReadFrequently: true });
  oc.drawImage(rock, 0, 0, 64, 64);
  oc.globalCompositeOperation = "destination-in";
  oc.drawImage(water, 0, 0, 64, 64);
  if (!oc.getImageData(0, 0, 64, 64).data.some((value, i) => i % 4 === 3 && value > 8)) {
    effects.set(object, { mask, art, settings, resolution, image: null });
    return false;
  }

  const depth = canvas(w, h), dc = depth.getContext("2d");
  dc.setTransform(size, 0, 0, size, -area.x * size, -area.y * size);
  paintMask(dc, { image: mask.depth, bounds: mask.bounds });
  dc.resetTransform();
  const submerged = waterline(depth, area, size, b);
  const wet = copy(rock), wetCtx = wet.getContext("2d");
  wetCtx.globalCompositeOperation = "source-atop";
  wetCtx.fillStyle = `rgba(68,115,124,${settings.immersion / 210})`;
  wetCtx.fillRect(0, 0, w, h);
  wetCtx.globalCompositeOperation = "destination-in";
  wetCtx.drawImage(submerged, 0, 0);
  rc.drawImage(wet, 0, 0);
  // Reuse the water texture with a small, continuous refraction on submerged areas.
  const surface = refractedWater(water, area, size, settings.flow), sf = surface.getContext("2d");
  sf.globalCompositeOperation = "destination-in";
  sf.drawImage(submerged, 0, 0);
  sf.drawImage(rock, 0, 0);
  rc.save();
  rc.globalAlpha = (.08 + (100 - settings.clarity) * .007) * Math.min(1, settings.immersion / 65);
  rc.drawImage(surface, 0, 0);
  rc.restore();
  rc.globalCompositeOperation = "destination-out";
  rc.globalAlpha = settings.immersion / 200;
  rc.drawImage(submerged, 0, 0);
  rc.globalAlpha = 1;

  const result = canvas(w, h), out = result.getContext("2d");
  const dark = silhouette(rock, "rgba(22, 40, 45, .26)");
  out.save();
  out.filter = `blur(${Math.max(1, size * .035)}px)`;
  out.drawImage(dark, size * .015, size * .045, w * .97, h * .92);
  out.restore();
  if (settings.ripples) {
    out.drawImage(currentRipples(rock, water, object, art, area, size, settings), 0, 0);
  }
  out.drawImage(rock, 0, 0);
  effects.set(object, { mask, art, settings, resolution, image: result, area });
  ctx.drawImage(result, area.x, area.y, area.width, area.height);
  return true;
}
