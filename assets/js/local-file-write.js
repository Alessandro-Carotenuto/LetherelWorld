(() => {
  const jsonVersion = value => JSON.stringify(value);

  function assertVersion(value, expected) {
    if (jsonVersion(value) !== expected) {
      throw new Error("Il file è cambiato dopo il caricamento. Riapri la sezione per ricaricarlo.");
    }
  }

  function withWriteLock(operation) {
    return navigator.locks ? navigator.locks.request("letherel-repository", operation) : operation();
  }

  async function writeFile(file, content) {
    const writable = await file.createWritable();
    try {
      await writable.write(content);
      await writable.close();
    } catch (error) {
      await writable.abort?.().catch(() => {});
      throw error;
    }
  }

  window.LetherelLocalFileWrite = { jsonVersion, assertVersion, withWriteLock, writeFile };
})();
