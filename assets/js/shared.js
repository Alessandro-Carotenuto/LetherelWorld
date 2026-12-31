(() => {
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[character]));
  }

  function slugify(value) {
    return String(value ?? "").toLocaleLowerCase("it").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function formatCost(value) {
    const raw = String(value ?? "").trim();
    if (!raw) return "";
    const amount = Number(raw.replace(",", "."));
    return Number.isFinite(amount) ? `${amount.toLocaleString("it-IT", { maximumFractionDigits: 2 })} mo` : `${raw} mo`;
  }

  async function fetchJson(url, resource = url) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`${resource} JSON non disponibile (HTTP ${response.status}).`);
    return response.json();
  }

  async function loadJson(url, { context, resource = context, validate, invalidMessage, fallback }) {
    try {
      const data = await fetchJson(url, resource);
      if (validate && !validate(data)) throw new Error(invalidMessage);
      return data;
    } catch (error) {
      console.warn(`[${context}] JSON non caricato.`, error);
      return typeof fallback === "function" ? fallback() : fallback;
    }
  }

  window.LetherelShared = { escapeHtml, slugify, formatCost, fetchJson, loadJson };
})();
