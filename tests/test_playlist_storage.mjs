import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../local-admin/music-dashboard/playlist-storage.js", import.meta.url), "utf8");
const storage = vm.runInNewContext(`${source}\nplaylistStorage`, {});

test("playlist imports keep order and append without replacing existing playlists", () => {
  const playlists = [{ id: 3, name: "Taverna", tracks: [{ name: "Tema", path: "/music/tema.mp3" }] }];
  const imported = storage.decode(storage.encode(playlists));
  const combined = storage.append(playlists, imported);
  assert.equal(combined[0], playlists[0]);
  assert.notEqual(combined[1].id, playlists[0].id);
  assert.equal(combined[1].tracks[0].path, playlists[0].tracks[0].path);
  assert.throws(() => storage.decode('[{"name":"Test","tracks":[{"name":"Test","path":"https://example.test/track.mp3"}]}]'));
});
