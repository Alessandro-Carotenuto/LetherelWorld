import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../assets/js/content-catalog.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context);
const { isVisible, showsPlayerCharacter } = context.window.LetherelContent;
const cases = JSON.parse(await readFile(new URL("./fixtures/campaign-rules.json", import.meta.url), "utf8"));

test("campaign visibility and player directory follow the shared examples", () => {
  for (const { card, visible, directory } of cases) {
    assert.equal(isVisible(card), visible, card.nome);
    assert.equal(showsPlayerCharacter(card), directory, card.nome);
  }
});
