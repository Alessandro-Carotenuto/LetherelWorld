(() => {
  const { download } = window.LetherelMapmakerFiles;
  function areaExportBounds(project, currentOwnerPixels, state, marginPercent) {
    if (!currentOwnerPixels || !state || currentOwnerPixels.length !== project.width * project.height) return null;
    let minX = project.width, minY = project.height, maxX = -1, maxY = -1;
    for (let index = 0; index < currentOwnerPixels.length; index++) {
      if (currentOwnerPixels[index] !== state.code) continue;
      const x = index % project.width, y = (index / project.width) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (maxX < 0) return null;
    const padX = Math.max(24, Math.ceil((maxX - minX + 1) * marginPercent / 100));
    const padY = Math.max(24, Math.ceil((maxY - minY + 1) * marginPercent / 100));
    const x = Math.max(0, minX - padX), y = Math.max(0, minY - padY);
    return { x, y, width: Math.min(project.width, maxX + 1 + padX) - x, height: Math.min(project.height, maxY + 1 + padY) - y };
  }
  function exportRegion({ image, canvas, labelsLayer }, bounds, exportScale, filename) {
    if (!image.complete || !image.naturalWidth) { alert('Attendi il caricamento della mappa.'); return; }
    const { x, y, width, height } = bounds;
    const out = document.createElement('canvas'); out.width = width * exportScale; out.height = height * exportScale;
    const outCtx = out.getContext('2d');
    if (!outCtx) { alert('Il ritaglio è troppo grande per il browser.'); return; }
    // Smooth enlarged raster artwork; text and symbols are still drawn from SVG at export resolution.
    outCtx.imageSmoothingEnabled = filename !== 'letherel-mappa.png' && exportScale > 2;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(image, x, y, width, height, 0, 0, out.width, out.height);
    outCtx.drawImage(canvas, x, y, width, height, 0, 0, out.width, out.height);
    const labelScale = exportScale >= 3 ? exportScale
      : Math.max(exportScale, Math.min(3, Math.floor(Math.sqrt(32e6 / (width * height)))));
    const exportLabels = labelsLayer.cloneNode(true);
    exportLabels.removeAttribute('style');
    exportLabels.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
    exportLabels.setAttribute('width', String(width * labelScale));
    exportLabels.setAttribute('height', String(height * labelScale));
    const svg = new XMLSerializer().serializeToString(exportLabels);
    const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const labelImage = new Image();
    labelImage.onload = () => {
      if (labelScale > exportScale) {
        const sharpLabels = document.createElement('canvas');
        sharpLabels.width = width * labelScale; sharpLabels.height = height * labelScale;
        sharpLabels.getContext('2d').drawImage(labelImage, 0, 0);
        outCtx.imageSmoothingEnabled = true; outCtx.imageSmoothingQuality = 'high';
        outCtx.drawImage(sharpLabels, 0, 0, out.width, out.height);
      } else outCtx.drawImage(labelImage, 0, 0, out.width, out.height);
      URL.revokeObjectURL(svgUrl);
      out.toBlob(blob => blob ? download(blob, filename) : alert('Impossibile creare il PNG a questa risoluzione.'), 'image/png');
    };
    labelImage.onerror = () => { URL.revokeObjectURL(svgUrl); alert('Non è stato possibile esportare le etichette.'); };
    labelImage.src = svgUrl;
  }
  window.LetherelMapmakerImageExport = { areaExportBounds, exportRegion };
})();
