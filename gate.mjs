// Limits passcode guessing: 10 wrong tries per address, 100 in all, per 10 minutes.
// shortcut: counts live in one server instance; use a Vercel Firewall rule or a shared store if this stays public.
import { createHash, timingSafeEqual } from "node:crypto";

const WINDOW = 10 * 60 * 1000;
const sha = (text) => createHash("sha256").update(String(text ?? "")).digest();

export function makeGate(passcode, { perAddress = 10, total = 100 } = {}) {
  let wrong = []; // [time, address]
  return (given, address, now = Date.now()) => {
    wrong = wrong.filter(([t]) => now - t < WINDOW);
    if (wrong.length >= total || wrong.filter(([, a]) => a === address).length >= perAddress) return "locked";
    if (String(passcode ?? "").length >= 8 && timingSafeEqual(sha(given), sha(passcode))) return "ok";
    wrong.push([now, address]); // recorded before any delay, so parallel guesses count
    return "wrong";
  };
}
