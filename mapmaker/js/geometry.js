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

  window.LetherelMapmakerGeometry = { isSeaPixel, colorParts, randomAt, strokeSegments, viewportLayout };
})();
