(() => {
  const { jsonVersion, assertVersion, withWriteLock, writeFile } = window.LetherelLocalFileWrite;
  let rootHandle = null;

  function pathParts(path) {
    const parts = String(path).split("/");
    if (!parts.length || parts.some(part => !part || part === "." || part === "..")) {
      throw new Error(`Percorso non valido: ${path}`);
    }
    return parts;
  }

  async function fileHandle(path, create = false) {
    if (!rootHandle) throw new Error("Collega prima la cartella del progetto.");
    const parts = pathParts(path);
    let directory = rootHandle;
    for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part);
    return { directory, file: await directory.getFileHandle(parts.at(-1), { create }) };
  }

  async function readFile(path) {
    const { file } = await fileHandle(path);
    return file.getFile();
  }

  async function readJson(path) {
    try {
      return JSON.parse(await (await readFile(path)).text());
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error(`${path} non contiene JSON valido: ${error.message}`);
      throw error;
    }
  }

  async function writeText(path, content, { create = false } = {}) {
    const { file } = await fileHandle(path, create);
    await writeFile(file, content);
  }

  function writeJson(path, value, options) {
    return writeText(path, `${JSON.stringify(value, null, 2)}\n`, options);
  }

  async function exists(path) {
    try {
      await fileHandle(path);
      return true;
    } catch (error) {
      if (error.name === "NotFoundError") return false;
      throw error;
    }
  }

  async function removeFile(path) {
    const { directory, file } = await fileHandle(path);
    await directory.removeEntry(file.name);
  }

  async function pickFile(kind, imageFolder = "sito") {
    if (!rootHandle) throw new Error("Collega prima la cartella del progetto.");
    if (typeof window.showOpenFilePicker !== "function") {
      throw new Error("Il selettore dei file richiede Chrome o Edge.");
    }

    const root = rootHandle;
    const filters = {
      image: { description: "Immagini", accept: { "image/*": [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".avif", ".bmp", ".ico"] } },
      audio: { description: "Audio", accept: { "audio/*": [".mp3", ".wav", ".ogg", ".oga", ".m4a", ".aac", ".flac", ".opus", ".webm"] } }
    };
    const filter = filters[kind];
    let startIn = root;
    try {
      const media = await root.getDirectoryHandle("media");
      if (kind === "audio") {
        const library = await media.getDirectoryHandle("libreria-locale");
        startIn = await library.getDirectoryHandle("musica");
      } else {
        startIn = await media.getDirectoryHandle(imageFolder);
      }
    } catch (error) {
      if (error.name !== "NotFoundError") throw error;
    }
    const [file] = await window.showOpenFilePicker({
      id: `letherel-${kind}`,
      startIn,
      ...(filter ? { types: [filter], excludeAcceptAllOption: true } : {})
    });
    const parts = await root.resolve(file);
    if (root !== rootHandle) throw new Error("La cartella del progetto è cambiata. Seleziona di nuovo il file.");
    if (!parts?.length) throw new Error("Scegli un file dentro la cartella LetherelWorld collegata.");
    return "./" + parts.map(part => part.replace(/[%#?]/g, encodeURIComponent)).join("/");
  }

  async function connect() {
    if (!window.isSecureContext || typeof window.showDirectoryPicker !== "function") {
      throw new Error("Serve Chrome o Edge aggiornato per autorizzare la cartella locale del progetto.");
    }

    const selectedRoot = await window.showDirectoryPicker({ id: "letherel-local-admin", mode: "readwrite" });
    try {
      await selectedRoot.getFileHandle("index.html");
      const assets = await selectedRoot.getDirectoryHandle("assets");
      await assets.getDirectoryHandle("data");
      await selectedRoot.getDirectoryHandle("local-admin");
    } catch (error) {
      throw new Error("Seleziona la radice di LetherelWorld.", { cause: error });
    }
    if (rootHandle) await serialize(() => { rootHandle = selectedRoot; });
    else rootHandle = selectedRoot;
    return selectedRoot.name;
  }

  const catalog = new window.LetherelContent.ContentCatalog(readJson);
  let writeQueue = Promise.resolve();

  function serialize(operation) {
    const root = rootHandle;
    const run = () => {
      if (!root || root !== rootHandle) throw new Error("La cartella del progetto è cambiata.");
      return operation();
    };
    const result = writeQueue.then(() => withWriteLock(run));
    writeQueue = result.catch(() => {});
    return result;
  }

  function updateAdventures(change, { locked = false } = {}) {
    const update = async () => {
      const current = await catalog.read("adventures");
      const adventures = await change(current.adventures);
      if (!adventures) return current;
      const next = { ...current, adventures };
      await writeJson(window.LetherelContent.documents.adventures.path, next);
      return next;
    };
    return locked ? update() : serialize(update);
  }

  function createEditor(path) {
    let snapshot;
    let loadedRoot;
    let changed = false;
    async function readOptional(allowMissing) {
      try {
        return await readJson(path);
      } catch (error) {
        if (allowMissing && error.name === "NotFoundError") return undefined;
        throw error;
      }
    }
    return {
      get changed() { return changed; },
      async read({ allowMissing = false } = {}) {
        const previousRoot = loadedRoot;
        loadedRoot = null;
        const root = rootHandle;
        const value = await readOptional(allowMissing);
        if (root !== rootHandle) throw new Error("La cartella del progetto è cambiata.");
        const next = jsonVersion(value);
        changed = Boolean(previousRoot) && (previousRoot !== root || next !== snapshot);
        snapshot = next;
        loadedRoot = root;
        return value;
      },
      save(value, options = {}) {
        const expected = snapshot;
        const root = loadedRoot;
        return serialize(async () => {
          if (root !== rootHandle) throw new Error("Riapri la sezione prima di salvare.");
          const current = await readOptional(options.create);
          assertVersion(current, expected);
          await writeJson(path, value, options);
          snapshot = jsonVersion(value);
        });
      }
    };
  }

  function createFormEditor(path, setMessage) {
    const editor = createEditor(path);
    return {
      get changed() { return editor.changed; },
      read: options => editor.read(options),
      async save(value, options) {
        try {
          await editor.save(value, options);
          return true;
        } catch (error) {
          setMessage(`Salvataggio non riuscito: ${error.message}`, "error");
          return false;
        }
      }
    };
  }

  window.LocalRepository = { connect, exists, pickFile, readFile, readJson, removeFile, writeJson, catalog, updateAdventures, serialize, createEditor, createFormEditor };
})();
