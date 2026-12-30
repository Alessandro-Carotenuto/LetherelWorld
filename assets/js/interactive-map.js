(() => {
  const { symbols, svgElement, createSymbol } = window.LetherelMapMarker;
  const { presetStates } = window.LETHEREL_MAPMAKER_PRESET;
  const dataPath = "assets/data/mappa-interattiva.json";
  const imagePath = "media/sito/regno/mappa-casate-26-11-no-places.png";
  const blank = () => ({ markersVisible: true, markers: [] });
  const positioned = marker => Number.isFinite(marker.x) && Number.isFinite(marker.y);
  const slug = value => String(value ?? "").toLocaleLowerCase("it").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  function houseNames(markers) {
    const names = new Map(presetStates.map(([id, name]) => [id, name.replace(/^(Casata|La) /, "")]));
    for (const { house } of markers) {
      if (house && !names.has(slug(house))) names.set(slug(house), house);
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b, "it"));
  }

  function normalize(data, knownHouses) {
    if (!Array.isArray(data?.markers)) throw new Error("Il JSON non contiene i marcatori della mappa interattiva.");
    const ids = new Set();
    const markers = data.markers.map(marker => {
      if (typeof marker?.id !== "string" || !marker.id || ids.has(marker.id)) {
        throw new Error("Ogni marcatore deve avere un ID univoco.");
      }
      ids.add(marker.id);
      const onMap = positioned(marker);
      return {
        id: marker.id,
        name: typeof marker.name === "string" ? marker.name.trim().slice(0, 120) : "",
        type: Object.hasOwn(symbols, marker.type) ? marker.type : "city",
        house: typeof marker.house === "string" ? marker.house.trim() : knownHouses?.get(marker.id) || "",
        x: onMap ? Math.max(0, Math.min(1, marker.x)) : null,
        y: onMap ? Math.max(0, Math.min(1, marker.y)) : null,
        iconSize: Number.isFinite(marker.iconSize) ? Math.min(120, Math.max(16, marker.iconSize)) : 28,
        visible: marker.visible !== false,
        showName: marker.showName === true,
        placeId: typeof marker.placeId === "string" ? marker.placeId : ""
      };
    });
    return { markersVisible: data.markersVisible !== false, markers };
  }

  function fromProject(project, knownHouses) {
    const { width, height, locations } = project;
    if (!Array.isArray(locations) || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw new Error("Il progetto Mapmaker non contiene un livello di luoghi e una mappa valida.");
    }
    return normalize({
      markersVisible: project.locationsVisible !== false,
      markers: locations.map(location => ({
        ...location,
        x: positioned(location) ? location.x / width : null,
        y: positioned(location) ? location.y / height : null,
        showName: ["nest", "alabaster"].includes(slug(location.name)),
        placeId: ""
      }))
    }, knownHouses);
  }

  function resolvePlace(marker, places) {
    if (marker.placeId) return places.find(place => place.id === marker.placeId);
    const name = slug(marker.name);
    if (!name) return undefined;
    return places.find(place => place.id === name || slug(place.name) === name)
      || (marker.type === "forest" ? places.find(place => place.id === `foresta-${name}`) : undefined);
  }

  function mount(map, imageUrl) {
    const image = document.createElement("img");
    image.className = "interactive-map-image";
    image.src = imageUrl;
    image.width = 4680;
    image.height = 2624;
    image.alt = "Mappa del Regno di Letherel";
    image.draggable = false;
    const layer = document.createElement("div");
    layer.className = "interactive-map-markers";
    layer.setAttribute("role", "group");
    layer.setAttribute("aria-label", "Luoghi sulla mappa");
    map.classList.add("interactive-map");
    map.replaceChildren(image, layer);

    return function render(data, places, { onSelect, selectedId } = {}) {
      layer.replaceChildren();
      if (!data.markersVisible) return;
      for (const marker of data.markers) {
        if (!marker.visible || !positioned(marker)) continue;
        const place = resolvePlace(marker, places);
        const link = place && !onSelect;
        const pin = document.createElement(link ? "a" : "button");
        if (link) {
          pin.href = `#${encodeURIComponent(place.id)}`;
        } else {
          pin.type = "button";
          pin.addEventListener("click", () => onSelect ? onSelect(marker.id) : pin.focus());
        }
        pin.className = "interactive-pin";
        if (onSelect) {
          pin.dataset.markerId = marker.id;
          pin.setAttribute("aria-pressed", String(marker.id === selectedId));
        }
        pin.classList.toggle("always-name", marker.showName);
        pin.classList.toggle("selected", marker.id === selectedId);
        pin.style.left = `${marker.x * 100}%`;
        pin.style.top = `${marker.y * 100}%`;
        pin.style.setProperty("--pin-size", `${marker.iconSize * 100 / 2340}cqw`);
        const label = marker.name || place?.name || symbols[marker.type].label;
        pin.setAttribute("aria-label", label);
        const icon = svgElement("svg", { class: "interactive-pin-icon", viewBox: "-24 -24 48 48", "aria-hidden": "true" });
        icon.append(createSymbol(marker.type));
        const name = document.createElement("span");
        name.className = "interactive-pin-name";
        name.classList.toggle("without-page", !place);
        name.textContent = label;
        pin.append(icon, name);
        layer.append(pin);
      }
    };
  }

  function mountFilters(map, data, render) {
    const controls = document.createElement("div");
    controls.className = "atlas-filters";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Filtri della mappa");

    const label = document.createElement("label");
    label.className = "atlas-house-filter";
    label.textContent = "Mostra solo casata";
    const house = document.createElement("select");
    house.add(new Option("Tutte le casate", ""));
    for (const name of houseNames(data.markers)) house.add(new Option(name, slug(name)));
    label.append(house);

    const types = document.createElement("div");
    types.className = "atlas-type-filters";
    const typeOrder = new Set(["mountains", "forest", ...Object.keys(symbols)]);
    const activeTypes = new Set(typeOrder);

    function update() {
      const markers = data.markers.filter(marker =>
        activeTypes.has(marker.type) && (!house.value || house.value === slug(marker.house))
      );
      render({ ...data, markers });
    }

    for (const type of typeOrder) {
      const { label, filterLabel = label } = symbols[type];
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-pressed", "true");
      const icon = svgElement("svg", { viewBox: "-24 -24 48 48", "aria-hidden": "true" });
      icon.append(createSymbol(type));
      button.append(icon, document.createTextNode(filterLabel));
      button.addEventListener("click", () => {
        const enable = !activeTypes.has(type);
        if (enable) activeTypes.add(type);
        else activeTypes.delete(type);
        button.setAttribute("aria-pressed", String(enable));
        update();
      });
      types.append(button);
    }

    controls.append(label, types);
    map.before(controls);
    house.addEventListener("change", update);
    update();
  }

  window.LetherelInteractiveMap = {
    dataPath, imagePath, blank, positioned, houseNames, normalize, fromProject, resolvePlace, mount, mountFilters
  };
})();
