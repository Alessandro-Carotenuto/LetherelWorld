import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const window = {};
vm.runInNewContext(await readFile(new URL("../assets/js/site-navigation.js", import.meta.url), "utf8"), { window });
const { parseRoute, createLoader } = window.LetherelSiteNavigation;

test("route parsing preserves encoded anchors and tolerates malformed links", () => {
  assert.equal(parseRoute("regno/Origini%20di%20Letherel").anchor, "Origini di Letherel");
  assert.equal(parseRoute("%XX").page, "confraternita");
  assert.equal(parseRoute("ost/caccia-al-cacciatore").anchor, "caccia-al-cacciatore");
});

test("navigation loads only requested data, shares requests and retries failures", async () => {
  let calendarCalls = 0;
  let cassaCalls = 0;
  const load = createLoader({
    calendar: () => { calendarCalls++; },
    cassa: () => { if (++cassaCalls === 1) throw Error("Unavailable"); }
  });
  await Promise.all([load("calendar"), load("calendar")]);
  assert.equal(calendarCalls, 1);
  assert.equal(cassaCalls, 0);
  await assert.rejects(load("cassa"), /Unavailable/);
  await load("cassa");
  assert.equal(cassaCalls, 2);
});
