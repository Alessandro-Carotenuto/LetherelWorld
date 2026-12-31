(() => {
  const { node, renderCard } = window.LetherelPrintableCard;

  async function renderCardPng(data) {
    const stage = node("div", "cards-image-export");
    const card = renderCard(data);
    stage.append(card);
    document.body.append(stage);
    try {
      const rect = card.getBoundingClientRect();
      const copy = card.cloneNode(true);
      copy.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
      const cardStyles = [...document.styleSheets].flatMap(sheet => {
        try {
          return [...sheet.cssRules].filter(rule => rule.selectorText?.includes(".print-card"))
            .map(rule => rule.cssText);
        } catch {
          return [];
        }
      }).join("\n");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${rect.width}" height="${rect.height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml"><style>${cardStyles}</style>${copy.outerHTML}</div></foreignObject></svg>`;
      const picture = new Image();
      await new Promise((resolve, reject) => {
        picture.onload = resolve;
        picture.onerror = () => reject(new Error("Impossibile convertire la carta in immagine."));
        picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(rect.width * 3);
      canvas.height = Math.round(rect.height * 3);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas non disponibile.");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(picture, 0, 0, canvas.width, canvas.height);
      return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG non disponibile.")), "image/png"));
    } finally {
      stage.remove();
    }
  }

  window.LetherelPrintableCardImage = { renderCardPng };
})();
