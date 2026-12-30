import { angleOf, centerOf, localSize, poseBounds } from "./placement.js";
import { drawingScale } from "./project.js";

const silhouettes = new WeakMap();
function silhouette(art) {
  const { image, rect } = art;
  let entries = silhouettes.get(image);
  if (!entries) silhouettes.set(image, entries = new Map());
  const key = [rect.x, rect.y, rect.w, rect.h].join("/");
  if (entries.has(key)) return entries.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = rect.w; canvas.height = rect.h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = "#101923"; ctx.fillRect(0, 0, rect.w, rect.h);
  entries.set(key, canvas);
  return canvas;
}

export function drawCastShadow(ctx, object, art, depth) {
  if (!art || !depth?.enabled || !depth.strength) return;
  const center = centerOf(object), angle = angleOf(object) * Math.PI / 180;
  const direction = depth.direction * Math.PI / 180, distance = depth.length / 100;
  const { rect } = art;
  const local = localSize(object);
  const scale = Math.min(local.width / rect.w, local.height / rect.h) * drawingScale(object) / 100;
  const w = rect.w * scale, h = rect.h * scale;
  const transform = ctx.getTransform(), px = Math.hypot(transform.a, transform.b);
  ctx.save();
  ctx.translate(center.x + Math.cos(direction) * distance * .55, center.y + Math.sin(direction) * distance * .55);
  ctx.rotate(direction);
  ctx.scale(1 + distance * .65, .90);
  ctx.rotate(-direction);
  ctx.rotate(angle);
  ctx.globalAlpha *= depth.strength / 125;
  ctx.shadowColor = `rgba(8,15,22,${depth.ambient / 100})`;
  ctx.shadowBlur = px * (.065 + depth.ambient / 700);
  ctx.drawImage(silhouette(art), -w / 2, -h / 2, w, h);
  ctx.restore();
}

export function lightBlockers(groups, objects) {
  const wallNodes = new Set(groups.flatMap(group => group.nodes));
  const boxes = [...wallNodes].map(n => ({ x: n.x + .14, y: n.y + .14, width: .72, height: .72 }));
  for (const object of objects) {
    if (object.layer !== "upper" || wallNodes.has(object)) continue;
    boxes.push(poseBounds(object));
  }
  return boxes;
}

function rayHit(origin, dx, dy, box, radius) {
  let near = 0, far = radius;
  for (const [p, d, min, max] of [
    [origin.x, dx, box.x, box.x + box.width], [origin.y, dy, box.y, box.y + box.height],
  ]) {
    if (Math.abs(d) < 1e-8) { if (p < min || p > max) return radius; continue; }
    const a = (min - p) / d, b = (max - p) / d;
    near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b));
    if (near > far) return radius;
  }
  return far >= 0 ? Math.max(0, near - .015) : radius;
}

export function clipLight(ctx, light, blockers) {
  const nearby = blockers.filter(b => {
    const x = Math.max(b.x, Math.min(light.x, b.x + b.width));
    const y = Math.max(b.y, Math.min(light.y, b.y + b.height));
    return Math.hypot(x - light.x, y - light.y) < light.radius
      && !(light.x >= b.x && light.x <= b.x + b.width && light.y >= b.y && light.y <= b.y + b.height);
  });
  if (!nearby.length) return;
  const angles = Array.from({ length: 96 }, (_, i) => i * Math.PI * 2 / 96);
  for (const b of nearby) for (const x of [b.x, b.x + b.width]) for (const y of [b.y, b.y + b.height]) {
    const a = Math.atan2(y - light.y, x - light.x);
    for (const delta of [-.0002, 0, .0002]) angles.push((a + delta + Math.PI * 2) % (Math.PI * 2));
  }
  angles.sort((a, b) => a - b);
  ctx.beginPath();
  angles.forEach((angle, i) => {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    let distance = light.radius;
    for (const box of nearby) distance = Math.min(distance, rayHit(light, dx, dy, box, distance));
    const x = light.x + dx * distance, y = light.y + dy * distance;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  });
  ctx.closePath(); ctx.clip();
}
