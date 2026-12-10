# Why Now

Not who could buy. Who has a reason to look now.

Built for the SBL.so quest at the Mesa GTM Buildathon, 10 Dec 2026. A prototype, not an SBL product.

**Live:** https://why-now-signals.vercel.app (saved searches are open; live features need the team passcode)

## What it does
Give it a website or a product description. It works out the ideal customer, finds companies with a recent dated event, ranks them with the evidence, and helps you find the right person and send a reviewed email.

## Run it
Needs Node 24. Create `.env.local` with:

```
ANTHROPIC_API_KEY=
HUNTER_API_KEY=
EXA_API_KEY=
GMAIL_USER=
GMAIL_APP_PASSWORD=
```

```bash
npm install
npm run build:intro
node --env-file=.env.local server.mjs
```

Open http://localhost:3210. Tests: `npm test` and `npm run test:e2e`.

## Deploy
Pushing to `main` deploys to Vercel (`vercel.json` builds the static pages and the functions in `api/`). Live features need `APP_PASSCODE` and the keys set in the Vercel project. Public saved searches come from `public-runs.json`.

## Limits
- Public sources only. No LinkedIn login or scraping.
- "Verified" means the source page opened and names the company, not that every detail is confirmed.
- A purchase within 30 days is a prediction, not a fact.
