import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGate } from "./gate.mjs";

test("locks an address after ten wrong guesses, even for the right code, then opens again", () => {
  const gate = makeGate("right-passcode");
  assert.equal(gate("right-passcode", "a", 0), "ok");
  for (let i = 0; i < 10; i++) assert.equal(gate("nope", "a", i), "wrong");
  assert.equal(gate("right-passcode", "a", 20), "locked");
  assert.equal(gate("right-passcode", "b", 20), "ok");
  assert.equal(gate("right-passcode", "a", 11 * 60 * 1000), "ok");
});

test("a short or missing passcode never opens, and many addresses hit the overall cap", () => {
  assert.equal(makeGate("short")("short", "a"), "wrong");
  assert.equal(makeGate(undefined)(undefined, "a"), "wrong");
  const gate = makeGate("right-passcode");
  for (let i = 0; i < 100; i++) gate("nope", `ip${i}`, 0);
  assert.equal(gate("right-passcode", "fresh", 1), "locked");
});
