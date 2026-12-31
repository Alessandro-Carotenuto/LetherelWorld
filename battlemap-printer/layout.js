(() => {
  function minimumPages({ width, height }, { tileWidth, tileHeight }) {
    return {
      cols: Math.ceil(width / tileWidth - 1e-9),
      rows: Math.ceil(height / tileHeight - 1e-9)
    };
  }

  function pageRegion({ realWidth, realHeight, pixelsPerInchX, pixelsPerInchY, image }, col, row, format) {
    const { tileWidth, tileHeight } = format;
    const x = col * tileWidth;
    const y = row * tileHeight;
    const sourceX = Math.round(x * pixelsPerInchX);
    const sourceY = Math.round(y * pixelsPerInchY);
    const width = Math.min(tileWidth, realWidth - x);
    const height = Math.min(tileHeight, realHeight - y);
    if (width <= 0 || height <= 0) return null;
    const sourceWidth = Math.min(image.naturalWidth - sourceX,
      Math.round(Math.min(realWidth, (col + 1) * tileWidth) * pixelsPerInchX) - sourceX);
    const sourceHeight = Math.min(image.naturalHeight - sourceY,
      Math.round(Math.min(realHeight, (row + 1) * tileHeight) * pixelsPerInchY) - sourceY);
    if (sourceWidth <= 0 || sourceHeight <= 0) return null;
    return { sourceX, sourceY, sourceWidth, sourceHeight, width, height };
  }

  window.LetherelPrinterLayout = { minimumPages, pageRegion };
})();
