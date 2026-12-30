import { contains, drawingScale } from "./project.js";

const round = value => Math.round(value * 1000) / 1000;
export const freePose = object => object.offsetX !== undefined || object.offsetY !== undefined || object.angle !== undefined;
export const centerOf = object => ({
  x: object.x + object.width / 2 + (object.offsetX || 0),
  y: object.y + object.height / 2 + (object.offsetY || 0),
});
export const angleOf = object => (object.turn * 90 + (object.angle || 0)) % 360;
export const localSize = object => !freePose(object) && object.turn % 2
  ? { width: object.height, height: object.width } : { width: object.width, height: object.height };

export function poseAt(object, center, angle = angleOf(object)) {
  const x = Math.round(center.x - object.width / 2);
  const y = Math.round(center.y - object.height / 2);
  const degrees = ((angle % 360) + 360) % 360;
  const turn = Math.floor(degrees / 90);
  return { ...object, x, y, offsetX: round(center.x - x - object.width / 2),
    offsetY: round(center.y - y - object.height / 2), turn, angle: round(degrees - turn * 90) };
}

export function movePose(object, dx, dy) {
  if (!freePose(object) && Number.isInteger(dx) && Number.isInteger(dy)) {
    return { ...object, x: object.x + dx, y: object.y + dy };
  }
  const center = centerOf(object);
  return poseAt(toFree(object), { x: center.x + dx, y: center.y + dy });
}

export function toFree(object) {
  if (freePose(object)) return object;
  return poseAt({ ...object, ...localSize(object) }, centerOf(object), angleOf(object));
}

export function poseBounds(object) {
  const center = centerOf(object);
  const radians = angleOf(object) * Math.PI / 180;
  const scale = drawingScale(object) / 100;
  const local = localSize(object);
  const w = local.width * scale, h = local.height * scale;
  const width = Math.abs(Math.cos(radians)) * w + Math.abs(Math.sin(radians)) * h;
  const height = Math.abs(Math.sin(radians)) * w + Math.abs(Math.cos(radians)) * h;
  return { x: center.x - width / 2, y: center.y - height / 2, width, height };
}

export function fitsMap(bounds, object) {
  return contains(bounds, freePose(object) ? poseBounds(object) : object);
}

export function hitPose(object, point, margin = 0) {
  const center = centerOf(object);
  const radians = -angleOf(object) * Math.PI / 180;
  const dx = point.x - center.x, dy = point.y - center.y;
  const x = dx * Math.cos(radians) - dy * Math.sin(radians);
  const y = dx * Math.sin(radians) + dy * Math.cos(radians);
  const scale = drawingScale(object) / 100;
  const local = localSize(object);
  return Math.abs(x) <= local.width * scale / 2 + margin && Math.abs(y) <= local.height * scale / 2 + margin;
}

export function hitObject(project, point, layers, margin = 0) {
  for (const layer of layers) {
    if (!project.visibility[layer]) continue;
    for (let i = project.objects.length - 1; i >= 0; i--) {
      const object = project.objects[i];
      if (object.layer === layer && hitPose(object, point, margin)) return i;
    }
  }
  return -1;
}

export function randomSeed(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function strokePoints(points, next, spacing, limit = 100000) {
  const last = points.at(-1);
  if (!last) { points.push({ ...next }); return; }
  const dx = next.x - last.x, dy = next.y - last.y;
  const distance = Math.hypot(dx, dy);
  const steps = Math.floor(distance / spacing);
  for (let i = 1; i <= steps && points.length < limit; i++) {
    points.push({ x: round(last.x + dx * i * spacing / distance), y: round(last.y + dy * i * spacing / distance) });
  }
}

export function scatterAt(draft, point, bounds) {
  const { settings, random, objects } = draft;
  for (let n = 0; n < settings.count && objects.length < draft.limit; n++) {
    const theta = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * settings.radius;
    const center = { x: point.x + Math.cos(theta) * radius, y: point.y + Math.sin(theta) * radius };
    if (draft.centers.some(p => Math.hypot(p.x - center.x, p.y - center.y) < settings.spacing)) continue;
    const asset = draft.assets[Math.floor(random() * draft.assets.length)];
    const scale = Math.round(settings.minScale + random() * (settings.maxScale - settings.minScale));
    const object = poseAt({ ...draft.base, asset, scale }, center, settings.rotate ? random() * 360 : 0);
    if (!fitsMap(bounds, object)) continue;
    objects.push(object);
    draft.centers.push(center);
  }
}
