import { angleOf, centerOf, localSize, poseBounds } from "./placement.js";
import { drawingScale } from "./project.js";

const PIXELS_PER_TILE = 192;
const MAX_SIDE = 1024;
const PAD = .5;
const CACHE_LIMIT = 24;
const cache = new WeakMap();
const shores = new WeakMap();
const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// Small objects get a lighter, tighter shadow so the outline does not swallow them.
export const contactWeight = side => Math.max(.3, Math.min(1, side / .95));

// Heavy natural objects settle into the soil. Plants and built objects only get the dark halo.
export function sinksIntoGround(object, family) {
  return family?.category === "Rocce e minerali" || /tronchi-|ceppi-|trunk|stump/i.test(object.asset);
}

function canvas(width, height) {
  const image = document.createElement("canvas");
  image.width = Math.max(1, Math.round(width));
  image.height = Math.max(1, Math.round(height));
  return image;
}

function noise(x, y) {
  const hash = (a, b) => {
    let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const ix = Math.floor(x), iy = Math.floor(y), u = smooth(x - ix), v = smooth(y - iy);
  return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v)
    + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v;
}

function haloOf(sprite, size, color, passes) {
  const pad = Math.ceil(PAD * size);
  const dark = canvas(sprite.width, sprite.height), pen = dark.getContext("2d");
  pen.drawImage(sprite, 0, 0);
  pen.globalCompositeOperation = "source-in";
  pen.fillStyle = color;
  pen.fillRect(0, 0, dark.width, dark.height);
  const halo = canvas(sprite.width + pad * 2, sprite.height + pad * 2), ctx = halo.getContext("2d");
  for (const [blur, alpha] of passes) {
    ctx.filter = `blur(${Math.max(1, blur * size)}px)`;
    ctx.globalAlpha = alpha;
    ctx.drawImage(dark, pad, pad);
  }
  return halo;
}

function settle(sprite, size, amount, weight) {
  const { width, height } = sprite;
  const soft = canvas(width, height), pen = soft.getContext("2d", { willReadFrequently: true });
  pen.filter = `blur(${Math.max(1, .05 * (.5 + .5 * weight) * size)}px)`;
  pen.drawImage(sprite, 0, 0);
  const coverage = pen.getImageData(0, 0, width, height).data;
  const ctx = sprite.getContext("2d");
  const image = ctx.getImageData(0, 0, width, height), { data } = image;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (!data[i + 3]) continue;
    // Zero on the outline, one inside the object.
    const inside = (coverage[i + 3] / 255 - .5) * 2;
    if (inside >= 1) continue;
    const u = x / size, v = y / size;
    const grain = noise(u * 9, v * 9) * .6 + noise(u * 34, v * 34) * .4 - .5;
    const keep = 1 - amount * (1 - smooth((inside + grain * .75 + .05) / .4));
    const shade = 1 - .62 * weight * amount * (1 - smooth(inside));
    data[i] *= shade;
    data[i + 1] *= shade * .98;
    data[i + 2] *= shade * .92;
    data[i + 3] *= keep;
  }
  ctx.putImageData(image, 0, 0);
}

export function groundedArt(object, art, contact, sinks) {
  const { image, rect } = art;
  const local = localSize(object);
  const scale = Math.min(local.width / rect.w, local.height / rect.h) * drawingScale(object) / 100;
  const width = rect.w * scale, height = rect.h * scale;
  const size = Math.min(PIXELS_PER_TILE, MAX_SIDE / Math.max(width, height));
  let entries = cache.get(art);
  if (!entries) cache.set(art, entries = new Map());
  const key = [Math.round(width * size), Math.round(height * size), contact, sinks].join("/");
  if (entries.has(key)) return entries.get(key);
  const sprite = canvas(width * size, height * size), ctx = sprite.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, 0, 0, sprite.width, sprite.height);
  const amount = contact / 100, weight = contactWeight(Math.min(width, height)), spread = .55 + .45 * weight;
  // A broad falloff for ambient occlusion and a narrow one for the line of contact.
  const halo = haloOf(sprite, size, "#0d0f07",
    [[.15 * spread, .62 * weight * amount], [.045 * spread, .72 * weight * amount]]);
  const waterHalo = haloOf(sprite, size, "#0c2a35", [[.11 * spread, .5 * (.5 + .5 * weight) * amount]]);
  if (sinks) settle(sprite, size, amount, weight);
  const result = { image: sprite, rect: { x: 0, y: 0, w: sprite.width, h: sprite.height }, halo, waterHalo, size };
  if (entries.size >= CACHE_LIMIT) entries.delete(entries.keys().next().value);
  entries.set(key, result);
  return result;
}

function drawCentered(ctx, object, image, size, dx = 0, dy = 0) {
  const center = centerOf(object);
  ctx.save();
  ctx.translate(center.x + dx, center.y + dy);
  ctx.rotate(angleOf(object) * Math.PI / 180);
  ctx.drawImage(image, -image.width / size / 2, -image.height / size / 2, image.width / size, image.height / size);
  ctx.restore();
}

// Split the halo along the shoreline: soil gets a dark contact, water a soft blue shadow.
function shoreHalo(object, art, contact, water, direction) {
  const cached = shores.get(object);
  if (cached?.water === water && cached.art === art && cached.contact === contact && cached.direction === direction) return cached;
  const b = poseBounds(object), pad = PAD + .1;
  const area = { x: b.x - pad, y: b.y - pad, width: b.width + pad * 2, height: b.height + pad * 2 };
  const size = Math.min(128, MAX_SIDE / Math.max(area.width, area.height));
  const layer = () => {
    const image = canvas(area.width * size, area.height * size), ctx = image.getContext("2d", { willReadFrequently: true });
    ctx.setTransform(size, 0, 0, size, -area.x * size, -area.y * size);
    return { image, ctx };
  };
  const paintWater = ctx => ctx.drawImage(water.image, water.bounds.x, water.bounds.y, water.bounds.width, water.bounds.height);
  const grounded = groundedArt(object, art, contact, false);
  const cover = layer();
  drawCentered(cover.ctx, object, grounded.image, grounded.size);
  const alphaSum = () => {
    const { data } = cover.ctx.getImageData(0, 0, cover.image.width, cover.image.height);
    let sum = 0;
    for (let i = 3; i < data.length; i += 4) sum += data[i];
    return sum;
  };
  const total = alphaSum();
  cover.ctx.globalCompositeOperation = "destination-in";
  paintWater(cover.ctx);
  const share = total ? alphaSum() / total : 0;
  const result = { water, art, contact, direction, area, afloat: share > .25, image: null };
  const wet = layer();
  drawCentered(wet.ctx, object, grounded.waterHalo, grounded.size,
    Math.cos(direction) * .06, Math.sin(direction) * .06);
  wet.ctx.globalCompositeOperation = "destination-in";
  paintWater(wet.ctx);
  const land = layer();
  drawCentered(land.ctx, object, grounded.halo, grounded.size);
  land.ctx.globalCompositeOperation = "destination-out";
  paintWater(land.ctx);
  land.ctx.globalCompositeOperation = "source-over";
  land.ctx.resetTransform();
  land.ctx.drawImage(wet.image, 0, 0);
  result.image = land.image;
  shores.set(object, result);
  return result;
}

// Draws the shadow under the object and returns the artwork to place on top of it.
export function drawContact(ctx, object, art, { amount, sinks, water, direction = 0 }) {
  if (water) {
    const shore = shoreHalo(object, art, amount, water, direction * Math.PI / 180);
    ctx.drawImage(shore.image, shore.area.x, shore.area.y, shore.area.width, shore.area.height);
    return groundedArt(object, art, amount, sinks && !shore.afloat);
  }
  const grounded = groundedArt(object, art, amount, sinks);
  drawCentered(ctx, object, grounded.halo, grounded.size);
  return grounded;
}
