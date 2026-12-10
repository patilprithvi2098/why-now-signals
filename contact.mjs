// On-demand contact lookup through Hunter. Nothing is saved or sent anywhere else.

// Prefer a person whose title shares words with the role to contact, then Hunter's confidence.
export function pickContact(emails, role) {
  const words = String(role ?? "").toLowerCase().match(/[a-z]{3,}/g)?.filter((w) => !["the", "and", "head", "chief", "officer", "manager"].includes(w)) ?? [];
  const match = (e) => words.filter((w) => `${e.position} ${e.department}`.toLowerCase().includes(w)).length;
  const best = emails.filter((e) => e.value && e.type !== "generic").sort((a, b) => match(b) - match(a) || b.confidence - a.confidence)[0];
  if (!best) return null;
  return {
    name: [best.first_name, best.last_name].filter(Boolean).join(" ") || "Name not given",
    title: best.position ?? "Title not given",
    email: best.value,
    confidence: best.confidence ?? null,
    roleMatch: match(best) > 0,
  };
}

async function hunter(path, params, key) {
  const res = await fetch(`https://api.hunter.io/v2/${path}?${new URLSearchParams(params)}`, {
    headers: { "X-API-KEY": key },
    signal: AbortSignal.timeout(10000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Hunter said: ${body.errors?.[0]?.details ?? res.status}`);
  return body.data ?? {};
}

export async function findContact({ company, domain, role }, key) {
  const site = String(domain ?? "").replace(/^(https?:\/\/)?(www\.)?/, "").split("/")[0];
  const data = await hunter("domain-search", { ...(site ? { domain: site } : { company }), limit: "10" }, key);
  const size = data.domain
    ? await hunter("companies/find", { domain: data.domain }, key).then((c) => c.metrics?.employees ?? null, () => null)
    : null;
  return {
    contact: pickContact(data.emails ?? [], role),
    matched: data.organization ?? null,
    domain: data.domain ?? null,
    size,
    // Without the company's own website, Hunter may have matched a namesake.
    certain: Boolean(site),
  };
}
