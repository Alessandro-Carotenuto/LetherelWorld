import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

test("character removal restores all modified files when a reference update fails", async () => {
  const files = new Map([
    ["assets/data/player-cards/index.json", ["lina.json"]],
    ["assets/data/player-cards/roster.json", { PG: ["Lina"] }],
    ["assets/data/player-cards/lina.json", { nome: "Lina", missionIds: ["missione"] }],
    ["assets/data/luoghi.json", { places: [{ characters: ["lina.json"] }] }]
  ]);
  const original = JSON.stringify([...files].sort());
  const readJson = async path => {
    if (!files.has(path)) throw Object.assign(new Error("Missing file"), { name: "NotFoundError" });
    return structuredClone(files.get(path));
  };
  const repository = {
    catalog: null,
    serialize: operation => operation(),
    readJson,
    exists: async path => files.has(path),
    removeFile: async path => { files.delete(path); },
    writeJson: async (path, value) => { files.set(path, structuredClone(value)); },
    updateAdventures: async () => { throw new Error("Adventure write failed"); }
  };
  const window = {};
  const context = vm.createContext({ window, LocalRepository: repository });
  for (const file of ["assets/js/shared.js", "assets/js/content-catalog.js", "assets/js/character-missions.js"]) {
    vm.runInContext(await readFile(new URL(`../${file}`, import.meta.url), "utf8"), context);
  }
  repository.catalog = new window.LetherelContent.ContentCatalog(readJson);
  vm.runInContext(await readFile(new URL("../local-admin/js/character-store.js", import.meta.url), "utf8"), context);
  await assert.rejects(window.LetherelCharacterStore.removeCharacter("lina.json"), /Adventure write failed/);
  assert.equal(JSON.stringify([...files].sort()), original);
});
