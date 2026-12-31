(() => {
  const { isSeaPixel, colorParts } = window.LetherelMapmakerGeometry;

  function createTerritoryEngine({ getProject, presetStates, image, neutralImage, baseMap,
    paintCanvas, paintCtx, paintHistoryCtx, eraseCtx, createCanvas = () => document.createElement('canvas') }) {
    let currentOwnerPixels = null, landMask = null, landPixels = null, baseOwnerPixels = null, baseEdgePixels = null, baseEdgeLayer = null, preservedEdgeLayer = null, baseSourcePixels = null, neutralMapLayer = null, baseFillLayer = null, zoneMaskLayer = null, zoneBorderLayer = null;

    function buildBaseOwnerLookup() {
      const lookup = new Map();
      presetStates.forEach(([, , color], index) => {
        const [red, green, blue] = colorParts(color);
        lookup.set((red << 16) | (green << 8) | blue, index + 1);
      });
      return lookup;
    }
    function buildEditableBaseLayers() {
      const project = getProject();
      const total = project.width * project.height;
      if (!baseSourcePixels || !baseOwnerPixels || !baseEdgePixels
        || baseSourcePixels.length !== total * 4
        || baseOwnerPixels.length !== total || baseEdgePixels.length !== total) return;
      const presetNeutralReady = project.map === baseMap && project.width === 2340 && project.height === 1312
        && neutralImage.complete && neutralImage.naturalWidth === 2324;
      let neutralPixels;
      if (presetNeutralReady) {
        const neutralCanvas = createCanvas(); neutralCanvas.width = project.width; neutralCanvas.height = project.height;
        const neutralContext = neutralCanvas.getContext('2d');
        neutralContext.fillStyle = '#b4d2f3'; neutralContext.fillRect(0, 0, project.width, project.height);
        neutralContext.drawImage(neutralImage, 0, -22);
        neutralPixels = neutralContext.getImageData(0, 0, project.width, project.height).data;
      } else neutralPixels = new Uint8ClampedArray(baseSourcePixels);
      const fillImage = new ImageData(new Uint8ClampedArray(total * 4), project.width, project.height);
      const stateColors = new Map(project.states.map(state => [state.code, colorParts(state.color)]));
      for (let index = 0; index < total; index++) {
        const owner = baseOwnerPixels[index]; if (!owner) continue;
        const offset = index * 4;
        if (isSeaPixel(baseSourcePixels, offset)) continue;
        if (!presetNeutralReady) {
          neutralPixels[offset] = 238; neutralPixels[offset + 1] = 246; neutralPixels[offset + 2] = 251; neutralPixels[offset + 3] = 255;
        }
        const rgb = stateColors.get(owner); if (!rgb) continue;
        fillImage.data[offset] = rgb[0]; fillImage.data[offset + 1] = rgb[1]; fillImage.data[offset + 2] = rgb[2]; fillImage.data[offset + 3] = 255;
      }
      // Political outlines are a separate layer, so deleting preset paint cannot reveal a baked line.
      for (let index = 0; index < total && !presetNeutralReady; index++) if (baseEdgePixels[index]) {
        const offset = index * 4;
        neutralPixels[offset] = 238; neutralPixels[offset + 1] = 246; neutralPixels[offset + 2] = 251; neutralPixels[offset + 3] = 255;
      }
      neutralMapLayer = createCanvas(); neutralMapLayer.width = project.width; neutralMapLayer.height = project.height;
      neutralMapLayer.getContext('2d').putImageData(new ImageData(neutralPixels, project.width, project.height), 0, 0);
      baseFillLayer = createCanvas(); baseFillLayer.width = project.width; baseFillLayer.height = project.height;
      baseFillLayer.getContext('2d').putImageData(fillImage, 0, 0);
    }
    function buildLandMask() {
      const project = getProject();
      if (!project.width || !project.height || !image.complete || !image.naturalWidth) return;
      const source = createCanvas(); source.width = project.width; source.height = project.height;
      const sourceContext = source.getContext('2d', { willReadFrequently: true }); sourceContext.drawImage(image, 0, 0, project.width, project.height);
      const pixels = sourceContext.getImageData(0, 0, project.width, project.height).data;
      baseSourcePixels = new Uint8ClampedArray(pixels);
      const total = project.width * project.height, waterCandidates = new Uint8Array(total), erodedWater = new Uint8Array(total), sea = new Uint8Array(total);
      for (let index = 0; index < total; index++) waterCandidates[index] = isSeaPixel(pixels, index * 4) ? 1 : 0;
      // Narrow blue waterways share the sea color; remove channels thinner than 3 px before clipping paint.
      for (let y = 1; y < project.height - 1; y++) for (let x = 1; x < project.width - 1; x++) {
        const index = y * project.width + x;
        if (!waterCandidates[index]) continue;
        let wideWater = true;
        for (let dy = -1; dy <= 1 && wideWater; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!waterCandidates[(y + dy) * project.width + x + dx]) { wideWater = false; break; }
        }
        if (wideWater) erodedWater[index] = 1;
      }
      for (let y = 1; y < project.height - 1; y++) for (let x = 1; x < project.width - 1; x++) {
        if (!erodedWater[y * project.width + x]) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sea[(y + dy) * project.width + x + dx] = 1;
      }
      const ownerLookup = buildBaseOwnerLookup();
      const cleanPixels = new Uint8ClampedArray(pixels), darkLines = new Uint8Array(total);
      for (let index = 0; index < total; index++) {
        const offset = index * 4, red = pixels[offset], green = pixels[offset + 1], blue = pixels[offset + 2];
        const luminance = red * .2126 + green * .7152 + blue * .0722;
        if (luminance < 105 && Math.max(red, green, blue) - Math.min(red, green, blue) < 55) darkLines[index] = 1;
      }
      for (let index = 0; index < total; index++) {
        if (!darkLines[index]) continue;
        const x = index % project.width, y = (index / project.width) | 0, samples = [[], [], []];
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= project.width || ny >= project.height) continue;
          const neighbor = ny * project.width + nx;
          if (darkLines[neighbor]) continue;
          const offset = neighbor * 4;
          for (let channel = 0; channel < 3; channel++) samples[channel].push(pixels[offset + channel]);
        }
        if (!samples[0].length) continue;
        const offset = index * 4;
        for (let channel = 0; channel < 3; channel++) {
          samples[channel].sort((a, b) => a - b);
          cleanPixels[offset + channel] = samples[channel][Math.floor(samples[channel].length / 2)];
        }
      }
      // Seed ownership from the exact state fills, then extend it across rivers and outlines.
      baseOwnerPixels = new Uint8Array(total); baseEdgePixels = darkLines;
      const fillable = new Uint8Array(total), ownerSeeds = new Uint8Array(total), ownerDistance = new Uint8Array(total), ownerQueue = new Int32Array(total); ownerDistance.fill(255); let queueLength = 0;
      for (let index = 0; index < total; index++) {
        if (sea[index]) continue;
        const offset = index * 4;
        if (Math.abs(cleanPixels[offset] - 238) + Math.abs(cleanPixels[offset + 1] - 246) + Math.abs(cleanPixels[offset + 2] - 251) < 32) continue;
        fillable[index] = 1;
        const owner = ownerLookup.get((cleanPixels[offset] << 16) | (cleanPixels[offset + 1] << 8) | cleanPixels[offset + 2]) || 0;
        if (owner) { baseOwnerPixels[index] = owner; ownerSeeds[index] = 1; ownerDistance[index] = 0; ownerQueue[queueLength++] = index; }
      }
      // Extend ownership only across thin outlines and river strokes; never propagate along a whole river network.
      for (let head = 0; head < queueLength; head++) {
        const index = ownerQueue[head], owner = baseOwnerPixels[index], x = index % project.width, y = (index / project.width) | 0;
        const nextDistance = ownerDistance[index] + 1;
        if (nextDistance > 4) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= project.width || ny >= project.height) continue;
          const neighbor = ny * project.width + nx;
          if (fillable[neighbor] && !baseOwnerPixels[neighbor]) { baseOwnerPixels[neighbor] = owner; ownerDistance[neighbor] = nextDistance; ownerQueue[queueLength++] = neighbor; }
        }
      }
      const smoothedOwners = new Uint8Array(baseOwnerPixels), neighborCounts = new Uint16Array(256);
      for (let index = 0; index < total; index++) {
        if (ownerSeeds[index] || !baseOwnerPixels[index]) continue;
        const x = index % project.width, y = (index / project.width) | 0; neighborCounts.fill(0);
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= project.width || ny >= project.height) continue;
          const owner = baseOwnerPixels[ny * project.width + nx]; if (owner) neighborCounts[owner]++;
        }
        let dominantOwner = 0, dominantCount = 0, runnerUpCount = 0;
        for (let owner = 1; owner < neighborCounts.length; owner++) {
          const count = neighborCounts[owner];
          if (count > dominantCount) { runnerUpCount = dominantCount; dominantCount = count; dominantOwner = owner; }
          else if (count > runnerUpCount) runnerUpCount = count;
        }
        if (dominantCount >= 20 && dominantCount > runnerUpCount * 1.5) smoothedOwners[index] = dominantOwner;
      }
      baseOwnerPixels = smoothedOwners;
      buildEditableBaseLayers();
      baseEdgeLayer = createCanvas(); baseEdgeLayer.width = project.width; baseEdgeLayer.height = project.height;
      const edgeContext = baseEdgeLayer.getContext('2d'), edgeImage = edgeContext.createImageData(project.width, project.height);
      for (let index = 0; index < total; index++) if (darkLines[index]) {
        const offset = index * 4; edgeImage.data[offset] = pixels[offset]; edgeImage.data[offset + 1] = pixels[offset + 1]; edgeImage.data[offset + 2] = pixels[offset + 2]; edgeImage.data[offset + 3] = 255;
      }
      edgeContext.putImageData(edgeImage, 0, 0);
      preservedEdgeLayer = createCanvas(); preservedEdgeLayer.width = project.width; preservedEdgeLayer.height = project.height;
      landMask = createCanvas(); landMask.width = project.width; landMask.height = project.height;
      const maskContext = landMask.getContext('2d'), maskImage = maskContext.createImageData(project.width, project.height);
      landPixels = new Uint8Array(total);
      for (let index = 0; index < total; index++) {
        if (sea[index]) continue;
        const x = index % project.width, y = (index / project.width) | 0;
        const edge = x === 0 || y === 0 || x === project.width - 1 || y === project.height - 1
          || sea[index - 1] || sea[index + 1] || sea[index - project.width] || sea[index + project.width];
        if (!edge) { maskImage.data[index * 4 + 3] = 255; landPixels[index] = 1; }
      }
      maskContext.putImageData(maskImage, 0, 0);
      return true;
    }
    function isLand(point) {
      const project = getProject();
      if (!landPixels || point.x < 0 || point.y < 0 || point.x >= project.width || point.y >= project.height) return false;
      return landPixels[Math.floor(point.y) * project.width + Math.floor(point.x)] === 1;
    }
    function buildZoneBorder(inspect) {
      const project = getProject();
      if (!paintCanvas.width || !paintCanvas.height || !landPixels || !baseOwnerPixels || !baseEdgePixels) { zoneMaskLayer = null; zoneBorderLayer = null; currentOwnerPixels = null; return; }
      const width = paintCanvas.width, height = paintCanvas.height, pixels = paintCtx.getImageData(0, 0, width, height).data, erasePixels = eraseCtx.getImageData(0, 0, width, height).data, paintHistoryPixels = paintHistoryCtx.getImageData(0, 0, width, height).data;
      const total = width * height, finalOwner = new Uint8Array(baseOwnerPixels), changed = new Uint8Array(total), painted = new Uint8Array(total), erased = new Uint8Array(total), crossedEdges = new Uint8Array(total), colorCodes = new Map(), stateColors = [], liveCodes = new Set(project.states.map(state => state.code)), edgeAxes = [[1, 0], [0, 1], [1, 1], [1, -1]];
      const hasDeletedPreset = presetStates.some((_, index) => !liveCodes.has(index + 1));
      for (let index = 0; index < total; index++) {
        if (finalOwner[index] && !liveCodes.has(finalOwner[index])) finalOwner[index] = 0;
        if (erasePixels[index * 4 + 3] >= 128 && landPixels[index] && (finalOwner[index] || paintHistoryPixels[index * 4 + 3] >= 128)) {
          erased[index] = 1;
          if (finalOwner[index]) changed[index] = 1;
          finalOwner[index] = 0;
        }
      }
      for (const state of project.states) {
        const [red, green, blue] = colorParts(state.color);
        colorCodes.set((red << 16) | (green << 8) | blue, state.code);
        stateColors.push({ red, green, blue, code: state.code });
      }
      function paintCodeAt(offset) {
        const red = pixels[offset], green = pixels[offset + 1], blue = pixels[offset + 2];
        const key = (red << 16) | (green << 8) | blue;
        if (colorCodes.has(key)) return colorCodes.get(key);
        let nearest = 0, shortestDistance = Infinity;
        for (const state of stateColors) {
          const distance = (red - state.red) ** 2 + (green - state.green) ** 2 + (blue - state.blue) ** 2;
          if (distance < shortestDistance) { shortestDistance = distance; nearest = state.code; }
        }
        colorCodes.set(key, nearest);
        return nearest;
      }
      function edgeNormalAt(index) {
        const x = index % width, y = (index / width) | 0; let normal = edgeAxes[0], lowestRun = Infinity;
        for (const axis of edgeAxes) {
          let run = 0;
          for (let distance = -3; distance <= 3; distance++) {
            const nx = x + axis[0] * distance, ny = y + axis[1] * distance;
            if (nx >= 0 && ny >= 0 && nx < width && ny < height && baseEdgePixels[ny * width + nx]) run++;
          }
          if (run < lowestRun) { lowestRun = run; normal = axis; }
        }
        return normal;
      }
      function brushCrossesOriginalEdge(index, paintCode) {
        const x = index % width, y = (index / width) | 0, normal = edgeNormalAt(index), paintedSides = [false, false], ownerSides = [0, 0];
        for (let side = 0; side < 2; side++) {
          const direction = side === 0 ? -1 : 1;
          for (let distance = 2; distance <= 5; distance++) {
            const nx = x + normal[0] * direction * distance, ny = y + normal[1] * direction * distance;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const neighbor = ny * width + nx, offset = neighbor * 4;
            if (!ownerSides[side] && baseOwnerPixels[neighbor]) ownerSides[side] = baseOwnerPixels[neighbor];
            if (pixels[offset + 3] >= 8 && paintCodeAt(offset) === paintCode) paintedSides[side] = true;
          }
        }
        return ownerSides[0] !== ownerSides[1] && paintedSides[0] && paintedSides[1];
      }
      for (let index = 0; index < total; index++) {
        const offset = index * 4; if (pixels[offset + 3] < 8) continue;
        const paintCode = paintCodeAt(offset); if (!paintCode) continue;
        let baseCode = finalOwner[index];
        if (baseCode !== paintCode) {
          const x = index % width, y = (index / width) | 0; let matchingOwners = 0, otherOwners = 0;
          for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const owner = baseOwnerPixels[ny * width + nx];
            if (owner === paintCode) matchingOwners++;
            else if (owner) otherOwners++;
          }
          // River and outline pixels inherit their surrounding territory instead of seeding a false region.
          if (matchingOwners >= 10 && matchingOwners > otherOwners * 1.5) baseCode = paintCode;
        }
        let touchesPaintState = paintCode === baseCode, paintsAcrossEdge = false;
        if (baseEdgePixels[index]) {
          for (let dy = -2; dy <= 2 && !touchesPaintState; dy++) for (let dx = -2; dx <= 2; dx++) {
            const x = index % width + dx, y = ((index / width) | 0) + dy;
            if (x < 0 || y < 0 || x >= width || y >= height) continue;
            const neighbor = y * width + x;
            if (baseOwnerPixels[neighbor] === paintCode) touchesPaintState = true;
          }
          // A brush near an old line is not enough to activate it. The painted color
          // must cover both sides of that line, otherwise an existing state's outer
          // edge would be redrawn as a second, jagged outline.
          paintsAcrossEdge = brushCrossesOriginalEdge(index, paintCode);
          if (paintsAcrossEdge) crossedEdges[index] = 1;
          if (baseCode !== paintCode && touchesPaintState && !paintsAcrossEdge) continue;
        }
        finalOwner[index] = paintCode; painted[index] = 1;
        if (baseCode !== paintCode || (baseEdgePixels[index] && paintsAcrossEdge)) changed[index] = 1;
      }

      currentOwnerPixels = finalOwner;
      // Outline only the painted footprint that changes ownership. Flooding through
      // the whole preset territory redraws its distant, untouched outer perimeter.
      const activeZone = new Uint8Array(total), visitedPaint = new Uint8Array(total), queue = new Int32Array(total);
      for (let start = 0; start < total; start++) {
        const code = finalOwner[start];
        if (!painted[start] || !code || visitedPaint[start]) continue;
        let head = 0, queueLength = 0, componentChangesOwnership = false;
        queue[queueLength++] = start; visitedPaint[start] = 1;
        while (head < queueLength) {
          const index = queue[head++], x = index % width, y = (index / width) | 0;
          if (changed[index]) componentChangesOwnership = true;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const neighbor = ny * width + nx;
            if (painted[neighbor] && finalOwner[neighbor] === code && !visitedPaint[neighbor]) { visitedPaint[neighbor] = 1; queue[queueLength++] = neighbor; }
          }
        }
        if (componentChangesOwnership) for (let index = 0; index < queueLength; index++) activeZone[queue[index]] = code;
      }

      // Remove original dark borders only where the merged territory now covers both sides.
      const internalEdges = new Uint8Array(total);
      for (let index = 0; index < total; index++) {
        if (!baseEdgePixels[index]) continue;
        const x = index % width, y = (index / width) | 0, normal = edgeNormalAt(index);
        const sides = [0, 0];
        for (let side = 0; side < 2; side++) {
          const direction = side === 0 ? -1 : 1;
          for (let distance = 2; distance <= 5; distance++) {
            const nx = x + normal[0] * direction * distance, ny = y + normal[1] * direction * distance;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const code = activeZone[ny * width + nx];
            if (code) { sides[side] = code; break; }
          }
        }
        if (sides[0] && sides[0] === sides[1]) internalEdges[index] = 1;
      }

      zoneBorderLayer = createCanvas(); zoneBorderLayer.width = width; zoneBorderLayer.height = height;
      const borderContext = zoneBorderLayer.getContext('2d'), output = borderContext.createImageData(width, height), border = new Uint8Array(total);
      for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
        const index = y * width + x;
        if (!landPixels[index]) continue;
        const zoneCode = activeZone[index];
        for (let dy = -1; dy <= 1 && !border[index]; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const neighbor = (y + dy) * width + x + dx, neighborCode = activeZone[neighbor];
          if (!neighborCode || neighborCode === zoneCode) continue;
          if (!zoneCode && finalOwner[index] !== neighborCode) border[index] = neighborCode;
          else if (zoneCode && zoneCode < neighborCode) border[index] = zoneCode;
        }
        if (!border[index] && erased[index] && !finalOwner[index]) {
          for (let dy = -1; dy <= 1 && !border[index]; dy++) for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const neighborCode = finalOwner[(y + dy) * width + x + dx];
            if (neighborCode) { border[index] = neighborCode; break; }
          }
        }
        if (border[index]) {
          let followsWater = false;
          for (let dy = -2; dy <= 2 && !followsWater; dy++) for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < width && ny < height && !landPixels[ny * width + nx]) { followsWater = true; break; }
          }
          if (followsWater) border[index] = 0;
        }
      }
      const expanded = new Uint8Array(total);
      for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
        const index = y * width + x, outlineCode = border[index];
        if (!outlineCode || activeZone[index]) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy, neighbor = ny * width + nx;
          if (!landPixels[neighbor] || activeZone[neighbor] || finalOwner[neighbor] === outlineCode) continue;
          let followsWater = false;
          for (let wy = -2; wy <= 2 && !followsWater; wy++) for (let wx = -2; wx <= 2; wx++) {
            const waterX = nx + wx, waterY = ny + wy;
            if (waterX >= 0 && waterY >= 0 && waterX < width && waterY < height && !landPixels[waterY * width + waterX]) { followsWater = true; break; }
          }
          if (!followsWater) expanded[neighbor] = outlineCode;
        }
      }
      for (let index = 0; index < total; index++) if (border[index] || expanded[index]) {
        const offset = index * 4; output.data[offset] = 20; output.data[offset + 1] = 29; output.data[offset + 2] = 31; output.data[offset + 3] = 235;
      }
      borderContext.putImageData(output, 0, 0);
      // Clear the old map border under both the recolored area and its replacement outline.
      zoneMaskLayer = createCanvas(); zoneMaskLayer.width = width; zoneMaskLayer.height = height;
      const zoneMaskContext = zoneMaskLayer.getContext('2d'), maskPixels = zoneMaskContext.createImageData(width, height);
      for (let index = 0; index < total; index++) {
        let clearOldLine = Boolean(erased[index] || changed[index] || crossedEdges[index] || border[index] || expanded[index] || internalEdges[index]);
        if (!clearOldLine && baseEdgePixels[index] && hasDeletedPreset) {
          const x = index % width, y = (index / width) | 0; let nearDeleted = false, nearLive = false;
          for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const owner = baseOwnerPixels[ny * width + nx];
            if (!owner) continue;
            if (liveCodes.has(owner)) nearLive = true; else nearDeleted = true;
          }
          if (nearDeleted && !nearLive) clearOldLine = true;
        }
        if (!clearOldLine && baseEdgePixels[index]) {
          const x = index % width, y = (index / width) | 0;
          for (let dy = -3; dy <= 3 && !clearOldLine; dy++) for (let dx = -3; dx <= 3; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < width && ny < height) {
              const neighbor = ny * width + nx;
              if (border[neighbor] || expanded[neighbor]) { clearOldLine = true; break; }
            }
          }
        }
        if (clearOldLine) maskPixels.data[index * 4 + 3] = 255;
      }
      zoneMaskContext.putImageData(maskPixels, 0, 0);
      if (baseEdgeLayer && preservedEdgeLayer) {
        const preservedContext = preservedEdgeLayer.getContext('2d');
        preservedContext.clearRect(0, 0, width, height); preservedContext.globalCompositeOperation = 'source-over'; preservedContext.drawImage(baseEdgeLayer, 0, 0);
        preservedContext.globalCompositeOperation = 'destination-out'; preservedContext.drawImage(zoneMaskLayer, 0, 0); preservedContext.globalCompositeOperation = 'source-over';
      }
      inspect?.({ finalOwner, changed, erased, activeZone, internalEdges, border, expanded, clearMask: maskPixels.data });
    }

    return {
      get currentOwnerPixels() { return currentOwnerPixels; },
      get landMask() { return landMask; },
      get landPixels() { return landPixels; },
      get baseOwnerPixels() { return baseOwnerPixels; },
      get baseEdgePixels() { return baseEdgePixels; },
      get preservedEdgeLayer() { return preservedEdgeLayer; },
      get neutralMapLayer() { return neutralMapLayer; },
      get baseFillLayer() { return baseFillLayer; },
      get zoneMaskLayer() { return zoneMaskLayer; },
      get zoneBorderLayer() { return zoneBorderLayer; },
      buildBaseOwnerLookup, buildEditableBaseLayers, buildLandMask, buildZoneBorder, isLand,
      clearOwnership() { currentOwnerPixels = null; },
      reset() { currentOwnerPixels = landMask = landPixels = baseOwnerPixels = baseEdgePixels = baseEdgeLayer = preservedEdgeLayer = baseSourcePixels = neutralMapLayer = baseFillLayer = zoneMaskLayer = zoneBorderLayer = null; }
    };
  }

  window.LetherelMapmakerTerritories = { createTerritoryEngine };
})();
