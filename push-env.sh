#!/bin/sh
# Run this yourself: it copies your keys from .env.local into your Vercel project, then redeploys.
cd "$(dirname "$0")/why-now-signals" || exit 1

printf 'Choose a team passcode (8 or more characters, letters and numbers): '
read -r CODE
[ "${#CODE}" -ge 8 ] || { echo "Too short. Nothing was changed."; exit 1; }

value() {
  node --env-file=../.env.local -e '
    const n = process.argv[1];
    let v = (process.env[n] ?? "").trim();
    if (n === "ANTHROPIC_API_KEY") v = v.match(/sk-ant-[A-Za-z0-9_-]+/)?.[0] ?? "";
    else if (n === "HUNTER_API_KEY") v = v.match(/[0-9a-f]{40}/)?.[0] ?? "";
    else if (n !== "GMAIL_USER") v = v.replace(/[\s"\x27]/g, "");
    process.stdout.write(v);
  ' "$1"
}

add() {
  [ -n "$2" ] || { echo "$1 is empty, skipped"; return; }
  npx --yes vercel@50.1.6 env rm "$1" production --yes >/dev/null 2>&1
  printf '%s' "$2" | npx --yes vercel@50.1.6 env add "$1" production >/dev/null 2>&1 && echo "$1 added" || echo "$1 FAILED"
}

for NAME in ANTHROPIC_API_KEY HUNTER_API_KEY EXA_API_KEY GMAIL_USER GMAIL_APP_PASSWORD; do
  add "$NAME" "$(value "$NAME")"
done
add APP_PASSCODE "$CODE"

echo "Redeploying so the keys take effect..."
npx --yes vercel@50.1.6 deploy --prod --yes 2>&1 | grep -E 'Aliased|Error'
