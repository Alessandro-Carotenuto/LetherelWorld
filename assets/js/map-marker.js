(() => {
  const ns = "http://www.w3.org/2000/svg";
  const symbols = {
    city: {
      label: "Città", fill: "#c9a977",
      path: "M -14 12 V -7 H -10 V -11 H -6 V -7 H -2 V -13 H 2 V -7 H 6 V -11 H 10 V -7 H 14 V 12 Z M -4 12 V 3 A 4 4 0 0 1 4 3 V 12"
    },
    mountains: {
      label: "Monti", filterLabel: "Montagne", fill: "#aeb8b9",
      path: "M -17 12 L -6 -12 L 2 4 L 8 -8 L 18 12 Z M -10 0 L -6 -7 L -2 0 M 5 1 L 8 -3 L 11 1"
    },
    forest: {
      label: "Foresta", filterLabel: "Foreste", fill: "#8aaa87",
      path: "M -10 -8 L -15 0 H -13 L -17 8 H -3 L -7 0 H -5 Z M -10 8 V 14 M 10 -8 L 5 0 H 7 L 3 8 H 17 L 13 0 H 15 Z M 10 8 V 14 M 0 -14 L -6 -2 H -4 L -9 10 H 9 L 4 -2 H 6 Z M 0 10 V 16"
    },
    structure: {
      label: "Strutture", fill: "#b88574", fillRule: "evenodd",
      path: "M -10 15 L -8 -4 L -13 -8 V -15 H -8 V -10 H -3 V -15 H 3 V -10 H 8 V -15 H 13 V -8 L 8 -4 L 10 15 Z M -4 15 V 7 A 4 4 0 0 1 4 7 V 15 Z M 0 -5 V -1"
    },
    district: {
      label: "Distretti", image: window.LetherelDistrictCrest
    }
  };

  function svgElement(tag, attributes) {
    const element = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    return element;
  }

  function createSymbol(type) {
    const { path, fill, fillRule = "nonzero", image } = Object.hasOwn(symbols, type) ? symbols[type] : symbols.city;
    const icon = document.createElementNS(ns, "g");
    const halo = svgElement("circle", {
      r: "22", fill: image ? "#272820" : "#f2f4ed", "fill-opacity": image ? "1" : ".94",
      stroke: image ? "#ae9358" : "#26313a", "stroke-width": "2"
    });
    const symbol = image ? svgElement("image", {
      href: image, x: "-18", y: "-18", width: "36", height: "36"
    }) : svgElement("path", {
      d: path, fill, "fill-rule": fillRule, stroke: "#26313a", "stroke-width": "2",
      "stroke-linecap": "round", "stroke-linejoin": "round"
    });
    if (type === "mountains") symbol.setAttribute("transform", "scale(0.92)");
    icon.append(halo, symbol);
    return icon;
  }

  window.LetherelMapMarker = { symbols, svgElement, createSymbol };
})();
