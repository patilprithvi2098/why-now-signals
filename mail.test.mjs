import { test } from "node:test";
import assert from "node:assert/strict";
import { checkMail } from "./mail.mjs";

test("only one clean recipient, subject and body get through", () => {
  const ok = { to: "a@b.co", subject: "Hi", body: "Hello" };
  assert.equal(checkMail(ok).text, "Hello");
  for (const bad of [{ to: "a@b.co,c@d.co" }, { to: "" }, { subject: "x\nBcc: z@z.co" }, { body: " " }]) assert.throws(() => checkMail({ ...ok, ...bad }));
});
