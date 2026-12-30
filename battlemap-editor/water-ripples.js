import { angleOf, centerOf, localSize, randomSeed } from "./placement.js";
import { drawingScale } from "./project.js";

// Project circular waves onto the map plane. Each wave has several tapered
// segments, with a small downstream drift as it moves away from the rock.
export function rippleArcs(center, halfWidth, halfHeight, angle, flow) {
  const radians = angle * Math.PI / 180, current = flow * Math.PI / 180;
  const rx = Math.hypot(halfWidth * Math.cos(radians), halfHeight * Math.sin(radians));
  const ry = Math.hypot(halfWidth * Math.sin(radians), halfHeight * Math.cos(radians));
  const seed = (Math.imul(Math.round(center.x * 1000), 73856093)
    ^ Math.imul(Math.round(center.y * 1000), 19349663)) >>> 0;
  const random = randomSeed(seed), arcs = [];
  for (const [distance, gain] of [[.035, 1], [.115, .68], [.23, .42]]) {
    const cx = center.x + Math.cos(current) * distance * .28;
    const cy = center.y + Math.sin(current) * distance * .28;
    const xRadius = Math.max(.07, rx * .92) + distance * 1.12;
    const yRadius = Math.max(.035, ry * .83) + distance * .65;
    const phase = random() * Math.PI * 2;
    const count = 4, step = Math.PI * 2 / count;
    for (let i = 0; i < count; i++) {
      const start = phase + i * step + random() * .42;
      const end = phase + (i + 1) * step - .23 - random() * .55;
      const downstream = (1 + Math.cos((start + end) / 2 - current)) / 2;
      arcs.push({ cx, cy, rx: xRadius, ry: yRadius, start, end, phase,
        gain: gain * (.62 + .38 * downstream), width: .010 + random() * .004 });
    }
  }
  return arcs;
}

function point(arc, theta) {
  const wave = 1 + .022 * Math.sin(theta * 3 + arc.phase) + .012 * Math.sin(theta * 7 - arc.phase);
  return { x: arc.cx + arc.rx * wave * Math.cos(theta), y: arc.cy + arc.ry * wave * Math.sin(theta) };
}

function ribbon(ctx, arc, width, offset, color) {
  const left = [], right = [], steps = 32;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, theta = arc.start + (arc.end - arc.start) * t;
    const p = point(arc, theta), before = point(arc, theta - .001), after = point(arc, theta + .001);
    const dx = after.x - before.x, dy = after.y - before.y, length = Math.hypot(dx, dy) || 1;
    const taper = Math.sin(Math.PI * t) ** .65;
    const half = width * .5 * taper * (.83 + .17 * Math.sin(t * 11 + arc.phase));
    left.push([p.x - dy / length * half, p.y + offset + dx / length * half]);
    right.push([p.x + dy / length * half, p.y + offset - dx / length * half]);
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const [i, p] of [...left, ...right.reverse()].entries()) {
    if (i) ctx.lineTo(...p); else ctx.moveTo(...p);
  }
  ctx.closePath();
  ctx.fill();
}

export function drawRippleArcs(ctx, object, art, flow, intensity) {
  const local = localSize(object), rect = art.rect;
  const scale = Math.min(local.width / rect.w, local.height / rect.h) * drawingScale(object) / 100;
  const arcs = rippleArcs(centerOf(object), rect.w * scale / 2, rect.h * scale / 2, angleOf(object), flow);
  for (const arc of arcs) {
    const alpha = intensity / 100 * arc.gain;
    // The displaced dark trough and pale crest give each wave a lit edge.
    ribbon(ctx, arc, arc.width * 1.4, .012, `rgba(20,43,47,${alpha * .32})`);
    ribbon(ctx, arc, arc.width, 0, `rgba(174,204,195,${alpha * .55})`);
  }
}
