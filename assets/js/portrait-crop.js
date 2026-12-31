(() => {
  const coverScale = (size, width, height) => size / Math.min(width, height);

  function cropGeometry(size, width, height, zoom, x, y) {
    const scale = coverScale(size, width, height) * zoom;
    const limitX = Math.abs(width * scale - size) / 2;
    const limitY = Math.abs(height * scale - size) / 2;
    return {
      scale,
      x: Math.max(-limitX, Math.min(limitX, x)),
      y: Math.max(-limitY, Math.min(limitY, y))
    };
  }

  window.LetherelPortraitCrop = { coverScale, cropGeometry };
})();
