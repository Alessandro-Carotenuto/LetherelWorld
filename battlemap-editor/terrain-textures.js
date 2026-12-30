import { cellKey } from "./map-tools.js";

const sourcePixels = new WeakMap();
const patches = new Map();
const PATCH_LIMIT = 900;
const PROFILE = {
  off: { width: .22, waviness: 0 },
  soft: { width: .28, waviness: .11 },
  rock: { width: .20, waviness: .17 },
};

function fade(from, to, value) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function edgeWeight(position, along, edge, direction, axis, profile) {
  const signed = direction < 0 ? position : position - 1;
  const reach = profile.width + profile.waviness;
  if (Math.abs(signed) >= reach) return 0;
  // Both tiles use the same world coordinates for the shared boundary.
  const phase = edge * 1.71 + axis * 8.53;
  const shift = profile.waviness * (
    .62 * Math.sin(along * 3.91 + phase) + .38 * Math.sin(along * 10.77 - phase)
  );
  const mix = fade(shift - profile.width, shift + profile.width, signed);
  return direction < 0 ? 1 - mix : mix;
}

function makeCanvas(size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return canvas;
}

function sampleSource(art, turn, size) {
  if (!sourcePixels.has(art)) sourcePixels.set(art, new Map());
  const samples = sourcePixels.get(art);
  const key = `${turn}/${size}`;
  if (samples.has(key)) return samples.get(key);
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { image, rect } = art;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(size / 2, size / 2);
  ctx.rotate(turn * Math.PI / 2);
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, -size / 2, -size / 2, size, size);
  const pixels = ctx.getImageData(0, 0, size, size).data;
  samples.set(key, pixels);
  return pixels;
}

function rasterize(object, samples, size, profile) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(size, size);
  const pixels = image.data;
  pixels.set(samples[4]);
  // Mirroring only the overlap lets the two patches share identical pixels at the join.
  const indices = [0, 0, 0, 0];
  const weights = [0, 0, 0, 0];
  const sources = [null, null, null, null];
  sources[0] = samples[4];
  for (let y = 0; y < size; y++) {
    const v = (y + .5) / size;
    const dy = v < .5 ? -1 : 1;
    const vertical = 4 + dy * 3;
    sources[2] = samples[vertical];
    for (let x = 0; x < size; x++) {
      const u = (x + .5) / size;
      const dx = u < .5 ? -1 : 1;
      const horizontal = 4 + dx;
      const mixX = edgeWeight(u, object.y + v, object.x + Number(dx > 0), dx, 0, profile);
      const mixY = edgeWeight(v, object.x + u, object.y + Number(dy > 0), dy, 1, profile);
      if (!mixX && !mixY) continue;

      sources[1] = samples[horizontal];
      sources[3] = samples[vertical + dx];
      const target = 4 * (y * size + x);
      const mirrorX = size - 1 - x;
      const mirrorY = size - 1 - y;
      indices[0] = target;
      indices[1] = 4 * (y * size + mirrorX);
      indices[2] = 4 * (mirrorY * size + x);
      indices[3] = 4 * (mirrorY * size + mirrorX);
      weights[0] = (1 - mixX) * (1 - mixY);
      weights[1] = mixX * (1 - mixY);
      weights[2] = (1 - mixX) * mixY;
      weights[3] = mixX * mixY;

      let total = 0, alpha = 0, red = 0, green = 0, blue = 0;
      for (let i = 0; i < 4; i++) {
        const source = sources[i];
        const weight = weights[i];
        if (!source || !weight) continue;
        const index = indices[i];
        const opacity = source[index + 3] * weight;
        total += weight;
        alpha += opacity;
        red += source[index] * opacity;
        green += source[index + 1] * opacity;
        blue += source[index + 2] * opacity;
      }
      pixels[target] = alpha ? red / alpha : 0;
      pixels[target + 1] = alpha ? green / alpha : 0;
      pixels[target + 2] = alpha ? blue / alpha : 0;
      pixels[target + 3] = total ? alpha / total : 0;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function terrainPatch(object, cells, mode, size, getArt) {
  const center = cells.get(cellKey(object));
  const neighborhood = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cell = cells.get(cellKey({ x: object.x + dx, y: object.y + dy }));
      neighborhood.push(mode !== "off" || cell?.family === center.family ? cell : null);
    }
  }
  const signature = JSON.stringify([mode, size, ...neighborhood.map(cell => cell && [cell.object.asset, cell.turn])]);
  const previous = patches.get(object);
  if (previous?.signature === signature) {
    patches.delete(object);
    patches.set(object, previous);
    return previous.canvas;
  }
  const art = neighborhood.map(cell => cell && getArt(cell.object.asset));
  if (art.some((sample, index) => !sample && neighborhood[index])) return null;
  const samples = art.map((sample, index) => sample && sampleSource(sample, neighborhood[index].turn, size));
  const canvas = rasterize(object, samples, size, PROFILE[mode]);
  if (patches.size >= PATCH_LIMIT) patches.delete(patches.keys().next().value);
  patches.set(object, { signature, canvas });
  return canvas;
}
