(() => {
  function isSeaPixel(data, index) {
    return Math.abs(data[index] - 180) + Math.abs(data[index + 1] - 210) + Math.abs(data[index + 2] - 243) < 39;
  }

  function colorParts(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  function randomAt(seed, stamp, vertex) {
    let value = (seed + Math.imul(stamp + 1, 374761393) + Math.imul(vertex + 1, 668265263)) | 0;
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  }

  function strokeSegments(stroke) {
    return stroke.segments || (stroke.points ? [stroke.points] : []);
  }

  function viewportLayout({ stageWidth, stageHeight, mapWidth, mapHeight, zoom, panX, panY }) {
    const scale = Math.min(stageWidth / mapWidth, stageHeight / mapHeight) * zoom;
    const width = Math.max(1, Math.round(mapWidth * scale));
    const height = Math.max(1, Math.round(mapHeight * scale));
    const maxPanX = Math.max(0, (width - stageWidth) / 2);
    const maxPanY = Math.max(0, (height - stageHeight) / 2);
    const clampedX = Math.max(-maxPanX, Math.min(maxPanX, panX));
    const clampedY = Math.max(-maxPanY, Math.min(maxPanY, panY));
    return {
      width, height, panX: clampedX, panY: clampedY,
      left: (stageWidth - width) / 2 + clampedX,
      top: (stageHeight - height) / 2 + clampedY
    };
  }

  function drawRoughStroke(stroke, target) {
    strokeSegments(stroke).forEach((points, segmentIndex) => {
      if (!points.length) return;
      const spacing = Math.max(2, stroke.size * .22), centers = [points[0]];
      let carry = 0;
      for (let index = 1; index < points.length; index++) {
        const from = points[index - 1], to = points[index], dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy);
        if (!length) continue;
        let distance = spacing - carry;
        while (distance < length) { centers.push({ x: from.x + dx * distance / length, y: from.y + dy * distance / length }); distance += spacing; }
        carry = Math.max(0, length - (distance - spacing));
      }
      centers.push(points.at(-1));
      const roughness = Math.max(0, Math.min(1, stroke.roughness ?? .35)), vertices = Math.round(28 - roughness * 16), seed = (stroke.seed || 1) + segmentIndex * 1009;
      target.beginPath();
      centers.forEach((center, stamp) => {
        for (let vertex = 0; vertex < vertices; vertex++) {
          const angle = vertex / vertices * Math.PI * 2;
          const jitter = (randomAt(seed, stamp, vertex) * 2 - 1) * roughness * .92;
          const radius = stroke.size * .5 * (1 + jitter), x = center.x + Math.cos(angle) * radius, y = center.y + Math.sin(angle) * radius;
          if (vertex === 0) target.moveTo(x, y); else target.lineTo(x, y);
        }
        target.closePath();
      });
      target.fillStyle = stroke.color; target.fill();
    });
  }
  function drawEraseStroke(stroke, target) {
    drawRoughStroke({ ...stroke, color: '#000' }, target);
  }

  window.LetherelMapmakerGeometry = { isSeaPixel, colorParts, drawRoughStroke, drawEraseStroke, viewportLayout };
})();
