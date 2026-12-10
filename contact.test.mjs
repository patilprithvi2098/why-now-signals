import { test } from "node:test";
import assert from "node:assert/strict";
import { pickContact } from "./contact.mjs";

test("picks the person in the buying role over a higher confidence stranger", () => {
  const emails = [
    { value: "a@x.com", position: "Designer", confidence: 99 },
    { value: "b@x.com", position: "Finance Controller", confidence: 60, first_name: "Bee" },
    { value: "info@x.com", type: "generic", confidence: 100 },
  ];
  assert.equal(pickContact(emails, "Head of Finance").email, "b@x.com");
  assert.equal(pickContact(emails, "Head of Legal").roleMatch, false);
  assert.equal(pickContact([], "CFO"), null);
});
