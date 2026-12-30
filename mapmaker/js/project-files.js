(() => {
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportProject(project) {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    download(blob, 'letherel-mapmaker.json');
  }

  function parseProject(text) {
    const project = JSON.parse(text);
    if (!project || !Array.isArray(project.states) || !Array.isArray(project.strokes) || !Array.isArray(project.labels)) {
      throw new Error('Il file non contiene un progetto World Mapmaker valido.');
    }
    return project;
  }

  function normalizeStateColors(project, presetStates, legacyPresetColors) {
    let nextCode = Math.max(presetStates.length, ...project.states.map(state => state.code || 0)) + 1;
    delete project.opacity;
    project.states.forEach(state => {
      const baseIndex = presetStates.findIndex(([key]) => state.id === `base-${key}`);
      if (baseIndex >= 0) {
        if (state.color?.toLowerCase() === legacyPresetColors[baseIndex]) {
          state.color = presetStates[baseIndex][2];
          project.strokes?.filter(stroke => stroke.stateId === state.id && stroke.color?.toLowerCase() === legacyPresetColors[baseIndex]).forEach(stroke => { stroke.color = state.color; });
        }
        state.baseColor = presetStates[baseIndex][2];
        state.code = baseIndex + 1;
      } else {
        state.baseColor ??= null;
        state.code ??= nextCode++;
      }
    });
  }
  function normalizeLocations(project) {
    if (!Array.isArray(project.locations)) project.locations = [];
    if (typeof project.locationsVisible !== 'boolean') project.locationsVisible = true;
    if (typeof project.labelsVisible !== 'boolean') project.labelsVisible = true;
    if (typeof project.portalsVisible !== 'boolean') project.portalsVisible = true;
    for (const location of project.locations) {
      if (typeof location.visible !== 'boolean') location.visible = true;
      location.iconSize = Number.isFinite(location.iconSize) ? Math.max(16, Math.min(120, location.iconSize)) : 44;
      location.labelSize = Number.isFinite(location.labelSize) ? Math.max(10, Math.min(80, location.labelSize)) : 24;
      if (!['top', 'bottom', 'right', 'left'].includes(location.labelPosition)) location.labelPosition = 'bottom';
      location.labelOffsetX = Number.isFinite(location.labelOffsetX) ? Math.max(-400, Math.min(400, location.labelOffsetX)) : 0;
      location.labelOffsetY = Number.isFinite(location.labelOffsetY) ? Math.max(-400, Math.min(400, location.labelOffsetY)) : 0;
    }
  }
  function restoreMissingAreaLabels(project, baseMap, baseLabels) {
    if (project.map !== baseMap || project.labels.length || !project.states.some(state => state.id.startsWith('base-'))) return false;
    const availableStates = new Set(project.states.map(state => state.id));
    project.labels = baseLabels
      .filter(label => availableStates.has(label.stateId))
      .map(label => ({ ...label }));
    return project.labels.length > 0;
  }
  window.LetherelMapmakerFiles = { download, exportProject, parseProject, normalizeStateColors, normalizeLocations, restoreMissingAreaLabels };
})();
