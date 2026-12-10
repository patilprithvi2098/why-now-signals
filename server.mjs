// Local demo server. Runs on this laptop only, so the API key is never exposed.
// Mesa key:  node --env-file=.env.local server.mjs
// Own key:   USE_BACKUP=1 node --env-file=.env.local server.mjs
import { createServer } from "node:http";
import { makeGate } from "./gate.mjs";
import { readFile, readdir } from "node:fs/promises";

if (process.env.USE_BACKUP) {
  process.env.ANTHROPIC_API_KEY = process.env.BACKUP_ANTHROPIC_API_KEY?.match(/sk-ant-[A-Za-z0-9_-]+/)?.[0];
  process.env.ANTHROPIC_MODEL ??= "claude-sonnet-5-5";
}
// Pick the key out even if it was pasted with quotes or a label around it.
process.env.HUNTER_API_KEY = process.env.HUNTER_API_KEY?.match(/\b[0-9a-f]{40}\b/)?.[0] ?? "";
const { run, makePlan } = await import("./pipeline.mjs");
const { sendMail } = await import("./mail.mjs");
const { findPeople, crossCheck } = await import("./exa.mjs");
process.env.EXA_API_KEY = process.env.EXA_API_KEY?.replace(/[\s"']/g, "") ?? "";
const { findContact } = await import("./contact.mjs");

const PORT = Number(process.env.PORT ?? 3210);
let busy = false;

const send = (res, status, type, body) => res.writeHead(status, { "content-type": `${type}; charset=utf-8` }).end(body);

const gate = makeGate(process.env.APP_PASSCODE);

// Some hosts read the body before we do, so take theirs when it is already there.
async function* chunks(req) {
  let ready;
  try {
    ready = req.body;
  } catch {
    ready = "not json";
  }
  if (ready === undefined) yield* req;
  else yield typeof ready === "string" || Buffer.isBuffer(ready) ? ready : JSON.stringify(ready);
}

export async function handler(req, res) {
  if (process.env.VERCEL) {
    // Public host: nothing that spends a key or sends mail runs without the team passcode.
    const address = req.headers["x-real-ip"] ?? String(req.headers["x-forwarded-for"] ?? "").split(",")[0];
    const verdict = gate(req.headers["x-passcode"], address);
    if (verdict !== "ok") {
      await new Promise((r) => setTimeout(r, 800));
      const [status, error] = verdict === "locked" ? [429, "Too many wrong passcodes. Wait 10 minutes."] : [401, "Wrong or missing passcode."];
      return send(res, status, "application/json", JSON.stringify({ error }));
    }
  } else if (!/^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host ?? "")) {
    // Blocks other websites from reaching this server and spending the key.
    return send(res, 403, "text/plain", "Local use only");
  }

  if (req.method === "GET" && req.url === "/tool") return send(res, 200, "text/html", await readFile(new URL("index.html", import.meta.url)));

  if (req.method === "GET" && (req.url === "/" || req.url === "/intro")) return send(res, 200, "text/html", await readFile(new URL("intro.html", import.meta.url)));
  if (req.method === "GET" && req.url === "/hero.js") return send(res, 200, "text/javascript", await readFile(new URL("hero.js", import.meta.url)));

  if (req.method === "GET" && req.url === "/app") return send(res, 200, "text/html", await readFile(new URL("dashboard.html", import.meta.url)));

  if (req.method === "GET" && req.url === "/api/runs") {
    const files = (await readdir(new URL("runs/", import.meta.url)).catch(() => [])).filter((f) => f.endsWith(".json")).sort().reverse().slice(0, 30);
    const all = await Promise.all(files.map((f) => readFile(new URL(`runs/${f}`, import.meta.url), "utf8").then(JSON.parse).catch(() => null)));
    return send(res, 200, "application/json", JSON.stringify(all.filter((r) => r?.leads)));
  }

  if (req.method === "GET" && req.url === "/api/saved") {
    const files = await readdir(new URL("runs/", import.meta.url)).catch(() => []);
    for (const f of files.filter((f) => f.endsWith(".json")).sort().reverse()) {
      const text = await readFile(new URL(`runs/${f}`, import.meta.url), "utf8");
      try {
        if (JSON.parse(text).leads.length >= 5) return send(res, 200, "application/json", text);
      } catch {
        console.error(`Skipping unreadable saved run ${f}`);
      }
    }
    return send(res, 404, "application/json", '{"error":"No saved run yet."}');
  }

  if (req.method === "POST" && req.url === "/api/contact" && req.headers["content-type"] === "application/json") {
    let raw = "";
    for await (const chunk of chunks(req)) {
      raw += chunk;
      if (raw.length > 2000) return send(res, 413, "application/json", '{"error":"Too long"}');
    }
    const reply = (status, o) => send(res, status, "application/json", JSON.stringify(o));
    let input;
    try {
      input = JSON.parse(raw);
    } catch {
      return reply(400, { error: "Bad request" });
    }
    if (!input?.company?.trim?.()) return reply(400, { error: "No company given." });
    if (!process.env.HUNTER_API_KEY) return reply(503, { error: "Add HUNTER_API_KEY to .env.local and restart the server." });
    try {
      return reply(200, await findContact(input, process.env.HUNTER_API_KEY));
    } catch (e) {
      console.error(e.message);
      return reply(502, { error: e.message.startsWith("Hunter said") ? e.message : "Could not reach Hunter." });
    }
  }

  if (req.method === "POST" && ["/api/icp", "/api/send", "/api/people", "/api/check"].includes(req.url) && req.headers["content-type"] === "application/json") {
    const reply = (status, o) => send(res, status, "application/json", JSON.stringify(o));
    let raw = "";
    for await (const chunk of chunks(req)) {
      raw += chunk;
      if (raw.length > 12000) return reply(413, { error: "Too long" });
    }
    let input;
    try {
      input = JSON.parse(raw) ?? {};
    } catch {
      return reply(400, { error: "Bad request" });
    }
    try {
      if (req.url === "/api/icp") {
        if (!input.product?.trim?.()) return reply(400, { error: "Enter your website or product first." });
        return reply(200, { icp: (await makePlan(input.product, "")).icp });
      }
      if (req.url === "/api/people") {
        if (!input.company?.trim?.()) return reply(400, { error: "No company given." });
        if (!process.env.EXA_API_KEY) return reply(503, { error: "Add EXA_API_KEY to .env.local and restart the server." });
        return reply(200, { people: await findPeople(input, process.env.EXA_API_KEY) });
      }
      if (req.url === "/api/check") {
        if (!input.company?.trim?.()) return reply(400, { error: "No company given." });
        if (!process.env.EXA_API_KEY) return reply(503, { error: "Add EXA_API_KEY to .env.local and restart the server." });
        return reply(200, { pages: await crossCheck(input, process.env.EXA_API_KEY) });
      }
      return reply(200, await sendMail(input));
    } catch (e) {
      console.error(e.message);
      return reply(e.status ?? 502, { error: e.status ? e.message : "That did not work. Check the key file and your connection." });
    }
  }

  if (req.method === "POST" && req.url === "/api/run" && req.headers["content-type"] === "application/json") {
    let raw = "";
    for await (const chunk of chunks(req)) {
      raw += chunk;
      if (raw.length > 20000) return send(res, 413, "text/plain", "Too long");
    }
    let input;
    try {
      input = JSON.parse(raw);
    } catch {
      return send(res, 400, "text/plain", "Bad request");
    }
    const { product, icp, plan } = input ?? {};
    if (!product?.trim?.() || typeof (icp ?? "") !== "string") return send(res, 400, "text/plain", "Enter your website or describe what you sell.");
    if (plan && !Array.isArray(plan.triggers)) return send(res, 400, "text/plain", "Bad request");

    res.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8" });
    const line = (o) => res.write(JSON.stringify(o) + "\n");
    if (busy) return res.end(JSON.stringify({ error: "A search is already running. Wait for it to finish." }) + "\n");
    busy = true;
    try {
      line({ result: await run(product, icp ?? "", (step, p) => line({ step, plan: p }), plan) });
    } catch (e) {
      console.error(e.message);
      line({ error: e.message.startsWith("Claude API") ? e.message : "The search failed. Try again, or open the saved run." });
    }
    busy = false;
    return res.end();
  }

  send(res, 404, "text/plain", "Not found");
}

if (!process.env.VERCEL) createServer(handler).listen(PORT, "127.0.0.1", () => console.log(`Open http://localhost:${PORT}  (model: ${process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5"}, key: ${process.env.USE_BACKUP ? "backup" : "primary"})`));
