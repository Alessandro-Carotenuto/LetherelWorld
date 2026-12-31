(() => {
  function parseRoute(raw = location.hash.slice(1)) {
    const separator = raw.indexOf("/");
    try {
      const page = decodeURIComponent(separator < 0 ? raw : raw.slice(0, separator)) || "confraternita";
      const anchor = separator < 0 ? "" : decodeURIComponent(raw.slice(separator + 1));
      return { page, anchor };
    } catch {
      return { page: "confraternita", anchor: "" };
    }
  }

  function createLoader(loaders) {
    const requests = new Map();
    return (...keys) => Promise.all(keys.map(key => {
      if (!requests.has(key)) {
        const request = Promise.resolve().then(loaders[key]).catch(error => {
          requests.delete(key);
          throw error;
        });
        requests.set(key, request);
      }
      return requests.get(key);
    }));
  }

  window.LetherelSiteNavigation = { parseRoute, createLoader };
})();
