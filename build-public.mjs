// Builds the Vercel copy: static pages plus passcode-protected functions. No keys are copied. Run: node build-public.mjs
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, copyFileSync } from "node:fs";
import { build } from "esbuild";

const OUT = "why-now-signals";
const NOTE = "Live search, contact lookup, cross-check and sending need the team passcode.";
for (const old of ["index.html", "app.html", "hero.js", "runs.json"]) rmSync(`${OUT}/${old}`, { force: true });
for (const dir of ["public", "api", "lib"]) mkdirSync(`${OUT}/${dir}`, { recursive: true });
for (const f of ["server", "gate", "pipeline", "contact", "mail", "exa"]) copyFileSync(`${f}.mjs`, `${OUT}/lib/${f}.mjs`);
for (const route of ["run", "icp", "send", "people", "check", "contact"]) writeFileSync(`${OUT}/api/${route}.mjs`, 'import { handler } from "../lib/server.mjs";\nexport default handler;\n');
const { dependencies } = JSON.parse(readFileSync("package.json", "utf8"));
writeFileSync(`${OUT}/package.json`, JSON.stringify({ private: true, type: "module", dependencies: { nodemailer: dependencies.nodemailer } }, null, 2) + "\n");
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error("missing: " + a); return s.replace(a, () => b); };

// no SBL logo or name as the brand on a public page
const mark = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>');
let hero = readFileSync("components/ui/cold-email-crowd-hero.tsx", "utf8");
hero = swap(hero, 'const LOGO = "https://sbl.so/wp-content/uploads/2025/11/FLXmDEQS2udAlMb8aorSbG2meg.avif";', `const LOGO = "${mark}";`);
hero = swap(hero, 'brand = "Sbl.so · Why Now"', 'brand = "Why Now"');
hero = swap(hero, "Hackathon prototype, not an official SBL product", "Prototype for an SBL.so buildathon quest, not an SBL product");
mkdirSync("qa/public-src", { recursive: true });
writeFileSync("qa/public-src/hero.tsx", hero);
writeFileSync("qa/public-src/main.tsx", 'import { createRoot } from "react-dom/client";\nimport Hero from "./hero";\ncreateRoot(document.getElementById("root")!).render(<Hero />);\n');
await build({ entryPoints: ["qa/public-src/main.tsx"], bundle: true, minify: true, jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, outfile: `${OUT}/public/hero.js`, logLevel: "error" });

writeFileSync(`${OUT}/public/index.html`, swap(swap(readFileSync("intro.html", "utf8"), "<title>Why Now: a prototype for SBL.so</title>", '<title>Why Now</title><meta name="robots" content="noindex">'), 'src="/hero.js"', 'src="/hero.js"'));

let app = readFileSync("dashboard.html", "utf8");
app = swap(app, "<title>Why Now: buying intelligence, a prototype for SBL.so</title>", '<title>Why Now: buying intelligence</title><meta name="robots" content="noindex">');
app = app.replace(/<img src="https:\/\/sbl\.so[^>]*>/, "");
app = swap(app, '<span class="label">Sbl.so Why Now</span>', '<span class="label">Why Now</span>');
app = swap(app, "Hackathon prototype, not an official SBL product", "Prototype for an SBL.so buildathon quest");
app = swap(app, '<p class="banner" id="message" role="alert" hidden></p>', `<p class="banner" style="margin:0 0 16px">${NOTE} Open <a href="#runs">Saved Runs</a> to explore real results.</p>\n    <p class="banner" id="message" role="alert" hidden></p>`);
const wrapper = `<script>
// live features send the team passcode; the server refuses them without it
const realFetch = window.fetch.bind(window);
window.fetch = async (url, opts) => {
  if (opts?.method !== "POST") return realFetch(url, opts);
  const refuse = (text) => new Response(url === "/api/run" ? text : JSON.stringify({ error: text }), { status: 401 });
  const code = sessionStorage.getItem("passcode") || prompt("Team passcode for live features:");
  if (!code) return refuse(${JSON.stringify(NOTE)});
  const res = await realFetch(url, { ...opts, headers: { ...opts.headers, "x-passcode": code } });
  if (res.status === 429) { sessionStorage.removeItem("passcode"); return refuse("Too many wrong passcodes. Wait 10 minutes."); }
  if (res.status === 401) { sessionStorage.removeItem("passcode"); return refuse("Wrong passcode, or the keys are not set up yet."); }
  sessionStorage.setItem("passcode", code);
  return res;
};
</script>
<script>
const $`;
app = swap(app, "<script>\nconst $", wrapper);
app = swap(app, "runs = await res.json();", 'runs = [...savedRuns(), ...(await res.json())];');
app = swap(app, "current = { ...result, live: true };", 'current = { ...result, live: true };\n    store.set("myRuns", [result, ...savedRuns()].slice(0, 10));');
writeFileSync(`${OUT}/public/app.html`, app);

// the newest good run for each product
const seen = new Set();
const runs = [];
for (const f of readdirSync("runs").sort().reverse()) {
  const r = JSON.parse(readFileSync(`runs/${f}`, "utf8"));
  if (r.leads.length >= 5 && !seen.has(r.product)) { seen.add(r.product); runs.push(r); }
}
writeFileSync(`${OUT}/public/runs.json`, JSON.stringify(runs));
writeFileSync(`${OUT}/vercel.json`, JSON.stringify({ cleanUrls: true, rewrites: [{ source: "/api/runs", destination: "/runs.json" }], functions: { "api/*.mjs": { maxDuration: 300 } }, headers: [{ source: "/(.*)", headers: Object.entries({ "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex", "Content-Security-Policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" }).map(([key, value]) => ({ key, value })) }] }, null, 2) + "\n");
console.log("runs published:", runs.map((r) => `${r.product.slice(0, 30)} (${r.leads.length})`).join("; "));
