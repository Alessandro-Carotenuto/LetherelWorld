import { randomSeed } from "./placement.js";
import { drawingScale } from "./project.js";

export const WALL_ART = "media/tavolo/mappe/battlemaps/asset-propri/elementi/mura-integre-varianti-2x2.png#0";
export const ROCK_TEXTURE = "media/tavolo/mappe/battlemaps/asset-propri/terreni/roccia-viva-fratturata-varianti-2x2.png#0";
export const isWall = object => (object.wall === true || object.asset.startsWith(WALL_ART.split("#")[0] + "#"))
  && object.width === 1 && object.height === 1 && drawingScale(object) === 100
  && !object.offsetX && !object.offsetY && !object.angle;
const groupCache = new WeakMap(), artCache = new WeakMap();
const key = (x, y) => `${x},${y}`;

export function wallGroups(project, objects) {
  if (!project.joins.linear) return [];
  const cached = groupCache.get(project.objects);
  if (cached?.visibility === project.visibility) return cached.groups;
  const cells = new Map();
  for (const object of objects) if (isWall(object)) cells.set(`${object.layer}:${key(object.x, object.y)}`, object);
  const visited = new Set(), groups = [];
  for (const [id, first] of cells) {
    if (visited.has(id)) continue;
    const nodes = [], edges = [], queue = [first];
    visited.add(id);
    for (let i = 0; i < queue.length; i++) {
      const object = queue[i], { x, y, layer } = object;
      nodes.push(object);
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const nextId = `${layer}:${key(x + dx, y + dy)}`, next = cells.get(nextId);
        if (!next) continue;
        if (dx > 0 || dy > 0) edges.push([object, next]);
        if (!visited.has(nextId)) { visited.add(nextId); queue.push(next); }
      }
    }
    groups.push({ layer: first.layer, nodes, edges });
  }
  groupCache.set(project.objects, { visibility: project.visibility, groups });
  return groups;
}

function makeCanvas(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(w)); canvas.height = Math.max(1, Math.ceil(h));
  return canvas;
}

function wallImage(group, getArt) {
  if (artCache.has(group)) return artCache.get(group);
  const { nodes, edges } = group;
  const art = nodes.map(node => getArt(node.asset));
  const texture = getArt(ROCK_TEXTURE);
  if (!texture || art.some(item => !item)) return null;
  const left = Math.min(...nodes.map(n => n.x)) - .25, top = Math.min(...nodes.map(n => n.y)) - .25;
  const width = Math.max(...nodes.map(n => n.x)) + 1.25 - left;
  const height = Math.max(...nodes.map(n => n.y)) + 1.25 - top;
  const size = Math.max(1, Math.floor(Math.min(144, 8192 / Math.max(width, height), Math.sqrt(12_000_000 / (width * height)))));
  const image = makeCanvas(width * size, height * size), ctx = image.getContext("2d");
  ctx.setTransform(size, 0, 0, size, -left * size, -top * size);
  const mask = makeCanvas(image.width, image.height), pen = mask.getContext("2d");
  pen.setTransform(size, 0, 0, size, -left * size, -top * size);
  pen.fillStyle = "#fff";
  const natural = nodes.some(node => node.wall && /rocce-compatte|rocce-varianti/i.test(node.asset));
  function radius(x, y) {
    return (natural ? .405 : .34) + .035 * Math.sin(x * 13.1 + y * 4.7)
      + .022 * Math.sin(y * 19.3 - x * 7.2);
  }
  for (const [a, b] of edges) {
    const dx = b.x - a.x, dy = b.y - a.y;
    pen.beginPath();
    for (const side of [1, -1]) for (let i = 0; i <= 16; i++) {
      const t = side === 1 ? i / 16 : 1 - i / 16;
      const x = a.x + .5 + dx * t, y = a.y + .5 + dy * t, r = radius(x, y);
      const px = x - dy * r * side, py = y + dx * r * side;
      if (side === 1 && i === 0) pen.moveTo(px, py); else pen.lineTo(px, py);
    }
    pen.closePath(); pen.fill();
  }
  for (const node of nodes) {
    const x = node.x + .5, y = node.y + .5;
    pen.beginPath();
    for (let i = 0; i <= 32; i++) {
      const a = i / 32 * Math.PI * 2, r = radius(x + Math.cos(a) * .15, y + Math.sin(a) * .15);
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (!i) pen.moveTo(px, py); else pen.lineTo(px, py);
    }
    pen.closePath(); pen.fill();
  }
  const tr = texture.rect;
  for (const node of nodes) {
    ctx.drawImage(texture.image, tr.x, tr.y, tr.w, tr.h, node.x - .04, node.y - .04, 1.08, 1.08);
  }
  for (const [index, node] of nodes.entries()) {
    const { image: source, rect } = art[index];
    ctx.save();
    ctx.translate(node.x + .5, node.y + .5);
    if ((node.x + node.y) % 2) ctx.scale(-1, 1);
    ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, -.62, -.62, 1.24, 1.24);
    ctx.restore();
  }
  ctx.resetTransform(); ctx.globalCompositeOperation = "destination-in"; ctx.drawImage(mask, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.setTransform(size, 0, 0, size, -left * size, -top * size);
  for (const node of nodes) {
    const random = randomSeed((node.x * 73856093 ^ node.y * 19349663) >>> 0);
    for (let i = 0; i < 7; i++) {
      const angle = random() * Math.PI * 2, distance = .38 + random() * .23;
      const x = node.x + .5 + Math.cos(angle) * distance, y = node.y + .5 + Math.sin(angle) * distance;
      const r = .018 + random() * .042;
      ctx.fillStyle = ["#64717a", "#48545d", "#77828a"][Math.floor(random() * 3)];
      ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x - r * .3, y - r * .8);
      ctx.lineTo(x + r, y - r * .3); ctx.lineTo(x + r * .6, y + r * .6); ctx.closePath(); ctx.fill();
    }
  }
  const result = { image, left, top, width, height };
  artCache.set(group, result);
  return result;
}

export function drawWall(ctx, group, getArt, depth, contact) {
  const wall = wallImage(group, getArt);
  if (!wall) return;
  ctx.save();
  const { a, b } = ctx.getTransform(), px = Math.hypot(a, b);
  const direction = (depth?.direction ?? 55) * Math.PI / 180;
  const length = depth?.enabled ? depth.length / 100 : .09;
  const strength = depth?.enabled ? depth.strength : contact;
  ctx.shadowColor = `rgba(8,15,22,${strength / 100})`;
  ctx.shadowBlur = px * (depth?.enabled ? .18 + depth.ambient / 250 : .13);
  ctx.shadowOffsetX = px * Math.cos(direction) * length;
  ctx.shadowOffsetY = px * Math.sin(direction) * length;
  ctx.drawImage(wall.image, wall.left, wall.top, wall.width, wall.height);
  ctx.restore();
}
