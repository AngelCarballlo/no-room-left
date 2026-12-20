import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resultGesture, gestureMarkup } from "../src/result-gesture.ts";

test("the end card uses only this winning player's valid hero", () => {
  const own = { kind: "hero", team: 0, hero: "scout" };
  assert.equal(resultGesture(own, 0), "scout");
  assert.equal(resultGesture(own, 1), undefined);
  assert.equal(resultGesture(own, null), undefined);
  assert.equal(resultGesture(undefined, 0), undefined);
  assert.equal(resultGesture({ ...own, kind: "minion" }, 0), undefined);
  assert.equal(resultGesture({ ...own, team: 2 }, 0), undefined);
  assert.equal(resultGesture({ ...own, hero: "<svg>" }, 0), undefined);
});

test("reduced motion or unsupported animation preferences use the final still, without a canvas", () => {
  const html = gestureMarkup("roller", "/game/");
  assert.match(html, /prefers-reduced-motion: no-preference/);
  assert.match(html, /srcset="\/game\/art\/result\/roller\.webp"/);
  assert.match(html, /src="\/game\/art\/result\/roller-still\.webp"/);
  assert.doesNotMatch(html, /<(canvas|video|script)/i);
});

test("each hero has a compact one-shot 224px result animation and a still", () => {
  function chunks(buffer) {
    assert.equal(buffer.toString("ascii", 0, 4), "RIFF");
    assert.equal(buffer.toString("ascii", 8, 12), "WEBP");
    assert.equal(buffer.readUInt32LE(4) + 8, buffer.length);
    const out = [];
    for (let at = 12; at + 8 <= buffer.length;) {
      const length = buffer.readUInt32LE(at + 4);
      out.push([buffer.toString("ascii", at, at+4), buffer.subarray(at+8,at+8+length)]);
      at += 8 + length + (length % 2);
    }
    return out;
  }
  for (const id of ["roller","boar","scout","smith","tide","spark"]) {
    const file = (tail) => readFileSync(new URL("../public/art/result/" + id + tail + ".webp", import.meta.url));
    const moving = file(""), still = file("-still");
    assert.ok(moving.length < 190_000, id);
    assert.ok(still.length < 15_000, id);
    const parts = chunks(moving);
    const animation = parts.find(([name]) => name === "ANIM")?.[1];
    const vp8x = parts.find(([name]) => name === "VP8X")?.[1];
    assert.equal(animation?.readUInt16LE(4), 1); // WEBP loop count 1 = play once.
    assert.equal(vp8x?.readUIntLE(4,3), 223);
    assert.equal(vp8x?.readUIntLE(7,3), 223);
    assert.ok(parts.filter(([name])=>name==="ANMF").length >= 16);
    assert.equal(chunks(still).some(([name])=>name==="ANIM"),false);
  }
});
