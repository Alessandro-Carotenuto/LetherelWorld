// Approximate distance from each water pixel to the nearest shore. Distances
// are capped because only the shallow band affects the rendering.
export function shoreDepth(pixels, width, height, pixelsPerTile, depth = new Uint8ClampedArray(width * height * 4)) {
  const count = width * height, limit = Math.min(65535, Math.ceil(pixelsPerTile * .8 * 3));
  const distance = new Uint16Array(count);
  for (let i = 0; i < count; i++) distance[i] = pixels[i * 4 + 3] < 110 ? 0 : limit;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    let d = distance[i];
    if (x) d = Math.min(d, distance[i - 1] + 3);
    if (y) {
      d = Math.min(d, distance[i - width] + 3);
      if (x) d = Math.min(d, distance[i - width - 1] + 4);
      if (x + 1 < width) d = Math.min(d, distance[i - width + 1] + 4);
    }
    distance[i] = d;
  }
  for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) {
    const i = y * width + x;
    let d = distance[i];
    if (x + 1 < width) d = Math.min(d, distance[i + 1] + 3);
    if (y + 1 < height) {
      d = Math.min(d, distance[i + width] + 3);
      if (x) d = Math.min(d, distance[i + width - 1] + 4);
      if (x + 1 < width) d = Math.min(d, distance[i + width + 1] + 4);
    }
    distance[i] = d;
  }
  for (let i = 0; i < count; i++) {
    const t = Math.min(1, distance[i] / Math.max(1, pixelsPerTile * 1.65));
    const smooth = t * t * (3 - 2 * t);
    const p = i * 4;
    depth[p] = depth[p + 1] = depth[p + 2] = 255;
    depth[p + 3] = Math.round(pixels[p + 3] * (.42 + .58 * smooth));
  }
  return depth;
}
