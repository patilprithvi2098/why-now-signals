import { test } from "node:test";
import assert from "node:assert/strict";
import { addSignals, asUrl, cleanQuery, rankLeads, filterCandidates, matchJobs, pageDate, parseJson, scoreLead } from "./pipeline.mjs";

const now = Date.parse("2026-12-10");
const base = { company: "Acme Pvt Ltd", companyType: "buyer", date: "2026-12-01", url: "u1", fit: 4, relevance: 4, type: "funding" };

test("rejects what cannot be proven and merges the same company", () => {
  const { leads, rejected } = filterCandidates(
    [
      base,
      { ...base, company: "Acme", url: "u2", type: "hiring" },
      { ...base, company: "NoDate", date: null },
      { ...base, company: "Old", date: "2026-01-01" },
      { ...base, company: "Board", companyType: "job_board" },
      { ...base, company: "Invented", url: "made-up" },
      { ...base, company: "Poor", fit: 1 },
    ],
    new Set(["u1", "u2"]),
    now,
  );
  assert.equal(leads.length, 1);
  assert.equal(leads[0].signals.length, 2);
  assert.equal(rejected.length, 5);
  assert.equal(scoreLead(leads[0]).parts.stacked, 10);
});

test("keeps only recent, relevant job titles", () => {
  const jobs = [
    ["Senior SDR", "a", "2026-12-01"],
    ["Designer", "b", "2026-12-01"],
    ["SDR", "c", "2025-01-01"],
  ];
  assert.deepEqual(matchJobs(jobs, ["sdr"], now).map((j) => j.url), ["a"]);
});

test("reads fenced and bare JSON", () => {
  assert.deepEqual(parseJson([{ type: "text", text: 'Here:\n```json\n[1]\n```' }]), [1]);
  assert.deepEqual(parseJson([{ type: "text", text: 'Sure {"a":1}' }]), { a: 1 });
});

test("drops companies outside the requested size", () => {
  const { leads, rejected } = filterCandidates([{ ...base, size: 6 }, { ...base, company: "Fits", size: 40 }], new Set(["u1"]), now, { sizeMin: 10, sizeMax: 100 });
  assert.deepEqual(leads.map((l) => l.company), ["Fits"]);
  assert.match(rejected[0].reason, /outside the size/);
});

test("a second signal must be a new type from a real search result", () => {
  const { leads } = filterCandidates([base], new Set(["u1"]), now);
  const e = { company: "Acme", type: "hiring", date: "2026-12-05", url: "u2", relevance: 3 };
  addSignals(leads, [{ ...e, type: "funding" }, { ...e, url: "made-up" }, { ...e, date: null }, { ...e, company: "Other" }, e], new Set(["u2"]), now);
  assert.deepEqual(leads[0].signals.map((s) => s.type), ["funding", "hiring"]);
});

test("two job posts or an unrelated event earn no stacking bonus", () => {
  const { leads } = filterCandidates([{ ...base, type: "leadership", url: "x.com/jobs/1" }], new Set(["x.com/jobs/1"]), now);
  assert.equal(leads[0].signals[0].type, "hiring");
  addSignals(leads, [{ company: "Acme", type: "other", date: "2026-12-05", url: "u2", relevance: 1 }], new Set(["u2"]), now);
  assert.equal(scoreLead(leads[0]).parts.stacked, 0);
});

test("home pages and companies in trouble are dropped", () => {
  const home = "https://news.example.com/";
  const { leads, rejected } = filterCandidates([base, { ...base, company: "Home", url: home }, { ...base, company: "Cut", signal: "Cut Co lays off 40 staff" }], new Set(["u1", home]), now);
  assert.deepEqual(leads.map((l) => l.company), ["Acme Pvt Ltd"]);
  assert.equal(rejected.length, 2);
  addSignals(leads, [{ company: "Acme", type: "other", date: "2026-12-05", url: "https://x.com/acme-is-shutting-down" }], new Set(["https://x.com/acme-is-shutting-down"]), now);
  assert.match(leads[0].dropped, /shutdown/);
});

test("reads the date a page declares", () => {
  assert.equal(pageDate('{"datePosted":"2026-11-02T10:00:00Z"}'), "2026-11-02");
  assert.equal(pageDate('<meta property="article:published_time" content="2026-10-30">'), "2026-10-30");
  assert.equal(pageDate("<p>Updated 2026</p>"), null);
});

test("queries get the current window, not stale years or headcounts", () => {
  const q = cleanQuery("India SaaS 10-100 employees raises funding 2024", now);
  assert.ok(!/2024|employees/.test(q), q);
  assert.match(q, /raises funding December 2026 OR October 2026 OR September 2026/);
});

test("a hire in the buying team ranks above a higher scoring indirect lead", () => {
  const ranked = rankLeads([{ company: "indirect", score: 90, signals: [{ direct: false }] }, { company: "direct", score: 60, signals: [{ direct: true }] }]);
  assert.equal(ranked[0].company, "direct");
});

test("recognises a website and rejects scraped lists", () => {
  assert.equal(asUrl("magicroll.ai"), "https://magicroll.ai");
  assert.equal(asUrl("https://sbl.so/"), "https://sbl.so/");
  assert.equal(asUrl("Expense software for finance teams"), null);
  const u = "https://fundup.ai/recently-funded";
  assert.match(filterCandidates([{ ...base, url: u }], new Set([u]), now).rejected[0].reason, /scraped/);
  for (const list of ["https://startup.jobs/roles/vp-of-sales", "https://x.com/news.html/page/28?page=48"])
    assert.equal(filterCandidates([{ ...base, url: list }], new Set([list]), now).leads.length, 0, list);
});
