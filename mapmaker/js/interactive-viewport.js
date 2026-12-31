(() => {
  const { viewportLayout } = window.LetherelMapmakerGeometry;

  function mount({ stage, map, toolbar, panel }) {
    const image = map.querySelector(".interactive-map-image");
    const mapWidth = Number(image.getAttribute("width"));
    const mapHeight = Number(image.getAttribute("height"));
    const control = name => toolbar.querySelector(`[data-zoom="${name}"]`);
    const panButton = control("pan");
    const iconsButton = control("icons");
    let zoom = 1;
    let zoomIcons = true;
    let panX = 0;
    let panY = 0;
    let panMode = false;
    let spaceHeld = false;
    let drag;
    let suppressClick = false;

    stage.style.aspectRatio = `${mapWidth} / ${mapHeight}`;

    function apply() {
      const { clientWidth: stageWidth, clientHeight: stageHeight } = stage;
      if (!stageWidth || !stageHeight) return;
      const layout = viewportLayout({ stageWidth, stageHeight, mapWidth, mapHeight, zoom, panX, panY });
      ({ panX, panY } = layout);
      for (const key of ["width", "height", "left", "top"]) map.style[key] = `${layout[key]}px`;
      map.style.setProperty("--map-zoom", String(zoom));
      map.style.setProperty("--pin-scale", String(zoomIcons ? 1 : 1 / zoom));
      control("level").textContent = `${Math.round(zoom * 100)}%`;
      control("out").disabled = zoom === 1;
      control("in").disabled = zoom === 8;
    }

    function zoomAt(factor, clientX, clientY) {
      const next = Math.min(8, Math.max(1, zoom * factor));
      if (next === zoom) return;
      const rect = stage.getBoundingClientRect();
      const x = (clientX ?? rect.left + rect.width / 2) - rect.left - rect.width / 2;
      const y = (clientY ?? rect.top + rect.height / 2) - rect.top - rect.height / 2;
      const view = window.LetherelViewportGeometry.zoomAround({ x: panX, y: panY, scale: zoom }, next, { x, y });
      panX = view.x;
      panY = view.y;
      zoom = next;
      apply();
    }

    function updateCursor() {
      stage.classList.toggle("panning-ready", panMode || spaceHeld);
      stage.classList.toggle("panning", Boolean(drag));
    }

    function endDrag() {
      if (!drag) return;
      const { id } = drag;
      drag = null;
      if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
      updateCursor();
    }

    function releaseSpace() {
      spaceHeld = false;
      updateCursor();
    }

    control("in").addEventListener("click", () => zoomAt(1.25));
    control("out").addEventListener("click", () => zoomAt(1 / 1.25));
    control("reset").addEventListener("click", () => {
      zoom = 1;
      panX = panY = 0;
      apply();
    });
    panButton.addEventListener("click", () => {
      panMode = !panMode;
      panButton.classList.toggle("active", panMode);
      panButton.setAttribute("aria-pressed", String(panMode));
      updateCursor();
    });
    iconsButton.addEventListener("click", () => {
      zoomIcons = !zoomIcons;
      iconsButton.classList.toggle("active", zoomIcons);
      iconsButton.setAttribute("aria-pressed", String(zoomIcons));
      apply();
    });

    stage.addEventListener("wheel", event => {
      if (!event.deltaY) return;
      event.preventDefault();
      zoomAt(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX, event.clientY);
    }, { passive: false });
    stage.addEventListener("pointerdown", event => {
      if (drag) return;
      suppressClick = event.button === 1 || (event.button === 0 && (panMode || spaceHeld));
      if (!suppressClick) return;
      event.preventDefault();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      stage.setPointerCapture(drag.id);
      updateCursor();
    }, true);
    stage.addEventListener("pointermove", event => {
      if (drag?.id !== event.pointerId) return;
      panX += event.clientX - drag.x;
      panY += event.clientY - drag.y;
      drag.x = event.clientX;
      drag.y = event.clientY;
      apply();
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      stage.addEventListener(type, event => { if (drag?.id === event.pointerId) endDrag(); });
    }
    stage.addEventListener("click", event => {
      if (event.detail === 0 || !suppressClick) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClick = false;
    }, true);

    window.addEventListener("keydown", event => {
      if (panel.hidden || event.code !== "Space" || event.target.closest?.("input, select, textarea, button, summary, a, [contenteditable]")) return;
      event.preventDefault();
      spaceHeld = true;
      updateCursor();
    });
    window.addEventListener("keyup", event => { if (event.code === "Space") releaseSpace(); });
    window.addEventListener("blur", () => { endDrag(); releaseSpace(); });

    new ResizeObserver(apply).observe(stage);
    apply();
    return () => { endDrag(); releaseSpace(); };
  }

  window.LetherelInteractiveViewport = { mount };
})();
