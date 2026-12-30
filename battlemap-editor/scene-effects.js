import { intersects } from "./project.js";
import { DETAILS, detailAsset } from "./scene-data.js";
import { clipLight } from "./depth-effects.js";

function centeredSquare(mark, radius) {
  return { x: mark.x - radius, y: mark.y - radius, width: radius * 2, height: radius * 2 };
}

export function visibleDetails(project, viewBounds = project.bounds) {
  if (!project.visibility.ground) return [];
  return (project.details ?? []).filter(mark => {
    const area = centeredSquare(mark, mark.size * Math.SQRT1_2);
    return intersects(area, project.bounds) && intersects(area, viewBounds);
  });
}

export function drawDetails(ctx, details, getArt) {
  for (const mark of details) {
    const art = getArt(detailAsset(mark.kind, mark.step));
    if (!art) continue;
    const { image, rect } = art;
    const factor = mark.size / Math.max(rect.w, rect.h);
    const width = rect.w * factor;
    const height = rect.h * factor;
    ctx.save();
    ctx.globalAlpha *= DETAILS[mark.kind].opacity * (mark.opacity ?? 1);
    ctx.translate(mark.x, mark.y);
    ctx.rotate(mark.angle * Math.PI / 180);
    if (mark.flip) ctx.scale(-1, 1);
    ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, -width / 2, -height / 2, width, height);
    ctx.restore();
  }
}

export function drawLights(ctx, lights, bounds, blockers = []) {
  if (!lights?.length) return;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (const light of lights) {
    const { x, y, radius, color, intensity } = light;
    const area = centeredSquare(light, radius);
    if (!intensity || !intersects(area, bounds)) continue;
    ctx.save();
    if (blockers.length) clipLight(ctx, light, blockers);
    const rgb = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16)).join(", ");
    const strength = intensity * .0055;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    for (const [position, gain] of [[0, 1], [.24, .69], [.63, .22], [1, 0]]) {
      glow.addColorStop(position, `rgba(${rgb}, ${gain * strength})`);
    }
    ctx.fillStyle = glow;
    ctx.fillRect(area.x, area.y, area.width, area.height);
    ctx.restore();
  }
  ctx.restore();
}

export function drawLightMarkers(ctx, lights, bounds, selected, scale) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(bounds.x, bounds.y, bounds.width, bounds.height);
  ctx.clip();
  ctx.lineWidth = 2 / scale;
  for (const [index, light] of lights.entries()) {
    if (index === selected) {
      ctx.save();
      ctx.strokeStyle = "#ffdf80";
      ctx.lineWidth = 1.4 / scale;
      ctx.setLineDash([6 / scale, 4 / scale]);
      ctx.beginPath();
      ctx.arc(light.x, light.y, light.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(light.x, light.y, Math.min(.25, 6 / scale), 0, Math.PI * 2);
    ctx.strokeStyle = "#221b15";
    ctx.fillStyle = light.color;
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
