# BriefReady – ScopeGuard

**Clarity Before Commitment.** Paste one client request and get a review that separates what the client actually said from what is still undecided, with the exact words behind every point.

Paste → Analyze → Review → Clarify → Prepare → Edit → Copy

> **Status:** MVP. Tested against a fake provider only; it has **not yet been run against the live Groq API**. See [docs/SUBMISSION.md](docs/SUBMISSION.md).

## Run locally

Requires Node 20.19 or newer.

```bash
npm install
cp .env.example .env.local   # then set GROQ_API_KEY
npm run dev                  # http://localhost:3000
```

Get a key at https://console.groq.com/keys. The key is read only on the server.

| Variable | Default | Purpose |
|---|---|---|
| `GROQ_API_KEY` | none | Required for AI analysis. Manual review works without it. |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Model used for both calls. |
| `GROQ_VERIFY` | `true` | Second "does the quote support this?" call. If `false`, nothing is marked Confirmed. |
| `ANALYSIS_TIMEOUT_MS` / `ANALYSIS_BUDGET_MS` | `30000` / `55000` | Per call / whole analysis. |
| `RATE_LIMIT_PER_MINUTE` | `8` | Per IP, per server instance. |
| `GROQ_BASE_URL` | none | Tests only. Leave unset in production. |

## First live check (do this before anything else)

1. Set the key, start the app, run each of the four examples.
2. Confirm that findings appear, quotes highlight correctly and nothing lands in "Needs manual review" unexpectedly.
3. If you see "Groq rejected the configuration", check the model name your key can use and set `GROQ_MODEL`.
4. Time a long request. Each analysis makes two calls.

## Test

```bash
npm run typecheck
npm test                 # Vitest, uses a local fake provider
npm run test:e2e         # Playwright; first time: npx playwright install chromium
npm run eval -- dev      # live Groq, needs GROQ_API_KEY; see eval/
```

## Publish

GitHub (create an empty repository first):

```bash
git remote add origin https://github.com/<owner>/<repo>.git
git push -u origin main
```

Vercel: import the repository, keep the Next.js preset, add `GROQ_API_KEY` (and optionally `GROQ_MODEL`) under Environment Variables, deploy. Then repeat the live check on the deployed URL.

## Layout

```
src/lib/domain/   pure rules: evidence, classification, states, risk, readiness, ranking, outputs
src/lib/server/   Groq adapter, prompts, pipeline, rate limit, input schema
src/app/api/      /api/analyze, /api/config
src/components/   interface (EN/ID)
tests/            unit, e2e, fake provider
eval/             40 synthetic cases and runner
```

Licence: proprietary, all rights reserved (as stated in the Round 1 proposal).
