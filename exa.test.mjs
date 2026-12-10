import { test } from "node:test";
import assert from "node:assert/strict";
import { pickCoverage, pickProfiles } from "./exa.mjs";

test("keeps only profile links and puts those naming the company first", () => {
  const out = pickProfiles(
    [
      { url: "https://linkedin.com/company/acme", title: "Acme" },
      { url: "https://www.linkedin.com/in/other", title: "Someone - Elsewhere" },
      { url: "https://in.linkedin.com/in/bee", title: "Bee - CFO at Acme" },
    ],
    "Acme Pvt Ltd",
  );
  assert.deepEqual(out.map((p) => [p.url.split("/").pop(), p.mentions]), [["bee", true], ["other", false]]);
});

test("coverage needs the whole company name", () => {
  const r = [{ url: "a", title: "The Stack raises funds" }, { url: "b", title: "The best tools of the year" }];
  assert.deepEqual(pickCoverage(r, "The Stack Pvt Ltd").map((x) => x.url), ["a"]);
});
