// Public LinkedIn profiles for a role at a company, from Exa's search index. We never log in to or scrape LinkedIn.
export function pickProfiles(results, company) {
  const word = String(company).split(/[\s(]/)[0].toLowerCase();
  return results
    .filter((r) => /^https:\/\/([a-z]+\.)?linkedin\.com\/in\//i.test(r.url ?? ""))
    .map((r) => ({ title: String(r.title ?? "Profile").slice(0, 160), url: r.url, mentions: `${r.title} ${r.text ?? ""}`.toLowerCase().includes(word) }))
    .sort((a, b) => b.mentions - a.mentions)
    .slice(0, 3);
}

export async function findPeople({ company, role }, key) {
  const res = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: { "x-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ query: `${String(role ?? "founder").slice(0, 100)} at ${company}`, category: "people", numResults: 6, contents: { text: { maxCharacters: 600 } } }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Exa said: ${body.error ?? res.status}`);
  return pickProfiles(body.results ?? [], company);
}

const TRUSTED = ["inc42.com", "yourstory.com", "entrackr.com", "tracxn.com", "crunchbase.com", "glassdoor.co.in", "glassdoor.com"];

// The whole name, not one word: "The Stack" must not match every page with "the".
export function pickCoverage(results, company) {
  const name = String(company).replace(/\(.*?\)|\b(pvt|private|ltd|limited|inc|llp)\b\.?/gi, "").trim().toLowerCase();
  const hit = new RegExp(`(^|[^a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`, "i");
  return results
    .filter((r) => hit.test(`${r.title ?? ""} ${r.text ?? ""}`))
    .map((r) => ({ title: String(r.title ?? "Page").slice(0, 160), url: r.url, date: r.publishedDate?.slice(0, 10) ?? null }))
    .slice(0, 4);
}

export async function crossCheck({ company, signal }, key) {
  const res = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: { "x-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ query: `${company}: ${String(signal ?? "").slice(0, 200)}`, includeDomains: TRUSTED, numResults: 10, contents: { text: { maxCharacters: 1500 } } }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Exa said: ${body.error ?? res.status}`);
  return pickCoverage(body.results ?? [], company);
}
