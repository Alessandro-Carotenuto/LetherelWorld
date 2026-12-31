(() => {
  function zoomAround(view, scale, point) {
    const ratio = scale / view.scale;
    return {
      x: point.x - (point.x - view.x) * ratio,
      y: point.y - (point.y - view.y) * ratio,
      scale
    };
  }

  window.LetherelViewportGeometry = { zoomAround };
})();
