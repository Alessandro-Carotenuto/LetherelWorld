import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

test("form editors preserve concurrent changes and allow reloading", async () => {
  const files = new Map([["calendar.json", '{"value":1}']]);
  const root = {
    name: "LetherelWorld",
    async getDirectoryHandle() { return this; },
    async getFileHandle(name, { create = false } = {}) {
      if (!files.has(name) && !create && name !== "index.html") {
        throw Object.assign(new Error("Missing file"), { name: "NotFoundError" });
      }
      return {
        async getFile() { return { text: async () => files.get(name) }; },
        async createWritable() {
          return {
            async write(value) { files.set(name, value); },
            async close() {},
            async abort() {}
          };
        }
      };
    }
  };
  const window = {
    isSecureContext: true,
    showDirectoryPicker: async () => root,
    LetherelContent: { ContentCatalog: class {} }
  };
  const context = { window, navigator: {} };
  const fileWrite = await readFile(new URL("../assets/js/local-file-write.js", import.meta.url), "utf8");
  vm.runInNewContext(fileWrite, context);
  const source = await readFile(new URL("../local-admin/js/repository.js", import.meta.url), "utf8");
  vm.runInNewContext(source, context);
  const repository = window.LocalRepository;
  await repository.connect();
  const messages = [];
  const first = repository.createFormEditor("calendar.json", (...message) => messages.push(message));
  const second = repository.createFormEditor("calendar.json", (...message) => messages.push(message));
  await first.read();
  await second.read();
  assert.equal(await first.save({ value: 2 }), true);
  assert.equal(await second.save({ value: 3 }), false);
  assert.equal(JSON.parse(files.get("calendar.json")).value, 2);
  assert.equal(messages[0][1], "error");
  await second.read();
  assert.equal(second.changed, true);
  assert.equal(await second.save({ value: 3 }), true);
  assert.equal(JSON.parse(files.get("calendar.json")).value, 3);
});
