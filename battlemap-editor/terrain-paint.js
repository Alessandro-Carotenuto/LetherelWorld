import { randomSeed } from "./placement.js";
import { terrainPatch } from "./terrain-textures.js";
import { isWaterAsset } from "./water-materials.js";

const cache = new WeakMap();
const stamps = new Map();
const textures = new WeakMap();
export function terrainVariants(id) {
  const match = /-varianti-2x2\.png#([0-3])$/i.exec(id);
  return match ? [0, 1, 2, 3].map(i => id.slice(0, -1) + i) : [id];
}
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function canvas(w, h) {
  const image = document.createElement("canvas");
  image.width = Math.max(1, Math.ceil(w));
  image.height = Math.max(1, Math.ceil(h));
  return image;
}

function brushStamp(stroke) {
  const key = [stroke.hardness, stroke.roughness, stroke.seed].join("/");
  if (stamps.has(key)) return stamps.get(key);
  const size = 160, image = canvas(size, size), ctx = image.getContext("2d");
  const pixels = ctx.createImageData(size, size);
  const random = randomSeed(stroke.seed);
  const waves = Array.from({ length: 7 }, (_, i) => {
    const angle = random() * Math.PI * 2, frequency = 2 ** (i / 2) * 2;
    return [Math.cos(angle) * frequency, Math.sin(angle) * frequency, random() * 6.28, 1 / (1 + i * .65)];
  });
  const rough = stroke.roughness / 100;
  const feather = .025 + (1 - stroke.hardness / 100) * .68;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size * 2 - 1, v = (y + .5) / size * 2 - 1;
    let noise = 0;
    for (const [a, b, phase, weight] of waves) noise += Math.sin(u * a + v * b + phase) * weight;
    const distance = Math.hypot(u, v) + noise * rough * .105;
    const alpha = (1 - smooth(1 - feather, 1, distance)) * (1 - smooth(.96, 1, Math.hypot(u, v)));
    const i = (y * size + x) * 4;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 255;
    pixels.data[i + 3] = Math.round(alpha * 255);
  }
  ctx.putImageData(pixels, 0, 0);
  if (stamps.size >= 48) stamps.delete(stamps.keys().next().value);
  stamps.set(key, image);
  return image;
}

function tileTexture(art, size, id, getArt) {
  let sizes = textures.get(art.image);
  if (!sizes) textures.set(art.image, sizes = new Map());
  const { rect } = art, key = [rect.x, rect.y, rect.w, rect.h, size, id].join("/");
  if (sizes.has(key)) return sizes.get(key);
  const variants = terrainVariants(id);
  if (variants.length === 4) {
    const artById = new Map(variants.map(v => [v, getArt(v)]));
    const random = randomSeed([...id].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 17));
    const n = 6, layout = Array.from({ length: n * n }, () => ({
      asset: variants[Math.floor(random() * 4)], turn: Math.floor(random() * 4),
    }));
    const cells = new Map(), objects = [];
    for (let y = -1; y <= n; y++) for (let x = -1; x <= n; x++) {
      const tile = layout[((y + n) % n) * n + (x + n) % n];
      const object = { ...tile, x, y };
      cells.set(`${x},${y}`, { object, turn: tile.turn, family: id });
      if (x >= 0 && y >= 0 && x < n && y < n) objects.push(object);
    }
    const image = canvas(size * n, size * n), ctx = image.getContext("2d");
    const sampleSize = Math.min(size, 128);
    ctx.scale(size / sampleSize, size / sampleSize);
    for (const object of objects) {
      const patch = terrainPatch(object, cells, "rock", sampleSize, asset => artById.get(asset));
      ctx.drawImage(patch, object.x * sampleSize, object.y * sampleSize, sampleSize, sampleSize);
    }
    sizes.set(key, image);
    return image;
  }
  const image = canvas(size * 2, size * 2), ctx = image.getContext("2d");
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
    ctx.save();
    ctx.translate(x ? size * 2 : 0, y ? size * 2 : 0);
    ctx.scale(x ? -1 : 1, y ? -1 : 1);
    ctx.drawImage(art.image, rect.x, rect.y, rect.w, rect.h, 0, 0, size, size);
    ctx.restore();
  }
  sizes.set(key, image);
  return image;
}

function strokeArea(stroke, bounds) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of stroke.points) {
    left = Math.min(left, p.x - stroke.radius); top = Math.min(top, p.y - stroke.radius);
    right = Math.max(right, p.x + stroke.radius); bottom = Math.max(bottom, p.y + stroke.radius);
  }
  return { left: Math.max(bounds.x, left), top: Math.max(bounds.y, top),
    right: Math.min(bounds.x + bounds.width, right), bottom: Math.min(bounds.y + bounds.height, bottom) };
}

function noiseAt(x, y, seed) {
  const hash = (a, b) => {
    let n = Math.imul(a ^ seed, 374761393) + Math.imul(b, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const ix = Math.floor(x), iy = Math.floor(y);
  let u = x - ix, v = y - iy;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v)
    + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v;
}

function polygonMask(ctx, stroke, originX, originY, size, width, height) {
  const resolution = Math.min(64, size);
  const mask = canvas(width / size * resolution, height / size * resolution);
  const pen = mask.getContext("2d", { willReadFrequently: true }), { width: w, height: h } = mask;
  pen.fillStyle = "#fff"; pen.beginPath();
  stroke.points.forEach((p, i) => {
    const x = (p.x - originX) * resolution, y = (p.y - originY) * resolution;
    if (i) pen.lineTo(x, y); else pen.moveTo(x, y);
  });
  pen.closePath(); pen.fill();
  const image = pen.getImageData(0, 0, w, h), data = image.data;
  const distance = new Float32Array(w * h), inside = new Uint8Array(w * h);
  for (let i = 0; i < inside.length; i++) inside[i] = data[i * 4 + 3] > 127 ? 1 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, s = inside[i];
    distance[i] = (x > 0 && inside[i - 1] !== s || x + 1 < w && inside[i + 1] !== s
      || y > 0 && inside[i - w] !== s || y + 1 < h && inside[i + w] !== s) ? .5 : 1e6;
  }
  const diagonal = Math.SQRT2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x) distance[i] = Math.min(distance[i], distance[i - 1] + 1);
    if (y) {
      distance[i] = Math.min(distance[i], distance[i - w] + 1);
      if (x) distance[i] = Math.min(distance[i], distance[i - w - 1] + diagonal);
      if (x + 1 < w) distance[i] = Math.min(distance[i], distance[i - w + 1] + diagonal);
    }
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (x + 1 < w) distance[i] = Math.min(distance[i], distance[i + 1] + 1);
    if (y + 1 < h) {
      distance[i] = Math.min(distance[i], distance[i + w] + 1);
      if (x) distance[i] = Math.min(distance[i], distance[i + w - 1] + diagonal);
      if (x + 1 < w) distance[i] = Math.min(distance[i], distance[i + w + 1] + diagonal);
    }
  }
  const feather = .025 + (1 - stroke.hardness / 100) * .34, rough = stroke.roughness / 100;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let d = distance[i] / resolution * (inside[i] ? 1 : -1);
    if (Math.abs(d) < feather + .3) {
      const wx = originX + x / resolution, wy = originY + y / resolution;
      d += rough * (.16 * noiseAt(wx * 1.6, wy * 1.6, stroke.seed)
        + .075 * noiseAt(wx * 4.7, wy * 4.7, stroke.seed + 11)
        + .035 * noiseAt(wx * 11, wy * 11, stroke.seed + 31));
    }
    const a = smooth(-feather, feather, d), p = i * 4;
    data[p] = data[p + 1] = data[p + 2] = 255; data[p + 3] = Math.round(a * 255);
  }
  pen.putImageData(image, 0, 0);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(mask, 0, 0, width, height);
}

export function terrainLayers(project, getArt) {
  const { terrainStrokes: strokes, bounds } = project;
  if (!project.visibility.ground || !strokes?.length) return null;
  const assets = strokes.filter(s => s.asset).flatMap(s => terrainVariants(s.asset).map(getArt));
  if (assets.some(a => !a)) return null;
  let entry = cache.get(strokes);
  if (!entry || entry.bounds !== bounds) {
    const size = Math.max(1, Math.floor(Math.min(160, 8192 / Math.max(bounds.width, bounds.height),
      Math.sqrt(16_000_000 / (bounds.width * bounds.height)))));
    const image = canvas(bounds.width * size, bounds.height * size), output = image.getContext("2d");
    const water = strokes.some(s => s.asset && isWaterAsset(s.asset)) ? canvas(image.width, image.height) : null;
    const waterPen = water?.getContext("2d");
    for (const stroke of strokes) {
      const area = strokeArea(stroke, bounds);
      if (area.right <= area.left || area.bottom <= area.top) continue;
      const x = Math.floor((area.left - bounds.x) * size), y = Math.floor((area.top - bounds.y) * size);
      const w = Math.ceil((area.right - bounds.x) * size) - x, h = Math.ceil((area.bottom - bounds.y) * size) - y;
      const layer = canvas(w, h), brush = layer.getContext("2d");
      const originX = bounds.x + x / size, originY = bounds.y + y / size;
      if (stroke.shape === "polygon") polygonMask(brush, stroke, originX, originY, size, w, h);
      else {
        const stamp = brushStamp(stroke), random = randomSeed(stroke.seed);
        brush.globalAlpha = stroke.points.length > 1 ? .42 : 1;
        for (const point of stroke.points) {
          const r = stroke.radius * size;
          brush.save();
          brush.translate((point.x - originX) * size, (point.y - originY) * size);
          brush.rotate(random() * Math.PI * 2);
          brush.drawImage(stamp, -r, -r, r * 2, r * 2);
          brush.restore();
        }
      }
      brush.globalAlpha = 1;
      if (stroke.asset) {
        brush.globalCompositeOperation = "source-in";
        const pattern = brush.createPattern(tileTexture(getArt(stroke.asset), size, stroke.asset, getArt), "repeat");
        pattern.setTransform(new DOMMatrix().translate(-originX * size, -originY * size));
        brush.fillStyle = pattern;
        brush.fillRect(0, 0, w, h);
      }
      output.save();
      output.globalCompositeOperation = stroke.asset ? "source-over" : "destination-out";
      output.globalAlpha = stroke.opacity / 100;
      output.drawImage(layer, x, y);
      output.restore();
      if (waterPen) {
        waterPen.save();
        waterPen.globalCompositeOperation = stroke.asset && isWaterAsset(stroke.asset) ? "source-over" : "destination-out";
        waterPen.globalAlpha = stroke.opacity / 100;
        waterPen.drawImage(layer, x, y);
        waterPen.restore();
      }
    }
    entry = { bounds, image, water };
    cache.set(strokes, entry);
  }
  return entry;
}

export function drawTerrainPaint(ctx, project, getArt) {
  const entry = terrainLayers(project, getArt);
  if (!entry) return;
  const { bounds } = project;
  ctx.drawImage(entry.image, bounds.x, bounds.y, bounds.width, bounds.height);
}
