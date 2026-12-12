# BriefReady – ScopeGuard

**Clarity before commitment.** Paste one client message and turn it into an evidence-backed, editable project brief before agreeing to work—without turning into a project management platform.

## Experience (2-page workflow, 3 capabilities)

- **Home:** Headline, short explanation, client-message textarea, optional examples, automatic project type suggestion (`Web Development`, `UI/UX Design`, or `General Project`) with an editable confirmation control, Groq privacy notice, and **Analyse Request** button (plus manual review fallback if unconfigured or unavailable).
- **Results:** Immutable original message alongside the review on desktop (stacked on mobile), featuring:
  - **1. Analyse — What we found:** Integrated documentation readiness score & status (`Blocked` / `Needs clarification` / `Ready for review`), critical blockers, scope risk warnings, and an optional expandable breakdown of the deterministic formulas, followed by `Confirmed`, `Unclear`, `Vague wording` (e.g., `modern`, `simple`, `ASAP`, `quickly`), `Missing decisions`, and `Needs manual review` (rejected claims), with exact source quotes, plain-language explanations, and user add/remove/restore controls.
  - **2. Clarify — Questions to ask your client:** Top 5 prioritised, editable questions (blocker + impact + dependency reach) with copy support and recorded user clarifications (clearly separated from client evidence).
  - **3. Generate Brief — Your project brief & Deliverables checklist:** Editable brief (`To be confirmed` for unresolved fields, stale-brief warning after review edits) and editable deliverables checklist, gated behind a review confirmation checkbox before copying.

## Architecture

```text
Browser (React 19, in-memory session only)
  ├─ Auto-suggests project type (src/lib/domain/profile.ts)
  ├─ POST /api/analyze { text, profile, language, consent }
  ▼
Next.js Route Handler (src/app/api/analyze/route.ts)
  ├─ Content-Type, 64 KB limit, Zod schema, per-IP rate limit
  ├─ Call 1: Extraction (Groq JSON Schema, temperature 0, no tools)
  ├─ Deterministic validation: exact UTF-16 quotes, numbers, concepts, negations, conflicts
  ├─ Call 2: Semantic support check (quote vs restated claim)
  └─ Vague-term contextual + word-list backstop -> Analysis
  ▼
Browser deterministic derivation (src/lib/domain/)
  └─ Field states -> Missing decisions -> Readiness (I2), Risks (I1), Ranking (I3) -> Questions, Brief, Checklist
```

## Run locally

Requires Node `>=20.19`.

```bash
npm install
cp .env.example .env.local   # set GROQ_API_KEY
npm run dev                  # http://localhost:3000
```

Create a key at `https://console.groq.com/keys`. Keys are read only on the server.

| Variable | Default | Purpose |
|---|---|---|
| `GROQ_API_KEY` | none | Required for AI analysis. Manual review works without it. |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Groq model used for extraction and semantic verification. |
| `GROQ_VERIFY` | `true` | Second semantic-support check. If `false`, findings stay `Unclear`. |
| `ANALYSIS_TIMEOUT_MS` / `ANALYSIS_BUDGET_MS` | `30000` / `55000` | Per-call timeout / total analysis budget. |
| `RATE_LIMIT_PER_MINUTE` | `8` | Per-IP rate limit per server instance. |
| `GROQ_BASE_URL` | none | Test override only. Leave unset in production. |

## Privacy & Data Handling

- **No database or login:** Analyses live only in browser memory and clear on reload (`sg-lang` UI language preference is stored in `localStorage`).
- **No raw request logging:** The server logs error codes and sanitized provider diagnostics only—never client messages, API keys, or model outputs.
- **Groq processing:** Text is sent to `api.groq.com` only after the user checks consent and submits. Groq does not train models on API inference data and does not retain standard inference requests by default (temporary error/abuse logs up to 30 days may apply unless Zero Data Retention is enabled in Groq Console).

## Dependencies

Key runtime and verification packages ([package.json](package.json)):
- `next` `^16.5.1`, `react` / `react-dom` `^19.3.1`, `zod` `^4.6.7`, `lucide-react` `^1.90.0`, `@fontsource-variable/plus-jakarta-sans` `^5.3.1`, `server-only` `^0.0.1`
- `tailwindcss` / `@tailwindcss/postcss` `^4.3.5`, `typescript` `5.9`
- `vitest` `^5.1.2`, `@playwright/test` `^1.63.0`, `@axe-core/playwright` `^4.14.1`, `tsx` `^4.23.15`

## Verification & Actual Results

Verified after the final edits on Windows (Node `v26.13.1`):

- **TypeScript (`npm run typecheck`):** Passed (`0` errors).
- **Unit tests (`npm test`):** `63/63` passed across 4 files (`dataset.test.ts` 2, `intelligence.test.ts` 11, `analysis.test.ts` 37, `pipeline.test.ts` 13; `pipeline.test.ts` uses the local fake Groq-compatible server).
- **End-to-end & accessibility (`PW_CHANNEL=chrome npm run test:e2e`):** `12/12` Playwright tests passed against `next start` + the local fake provider (covers project type auto-suggestion, full review/clarify/brief/checklist/copy flow, `Build a modern, simple website ASAP.`, `Build a five-page website.`, contextual deadlines, rejected unsupported claims, prompt injection, error/cancel recovery, manual review, Indonesian UI, 360px mobile layout, and axe-core checks with zero serious/critical violations).
- **Live Groq API check (`openai/gpt-oss-20b`, 15s spacing between requests):** `6/6` core scenarios succeeded with `validQuotes: true` and `0` prompt-injection confirmations; measured end-to-end pipeline latencies were `3511 ms`–`10490 ms` (5 of 6 under `5.3 s`; the longest compound restaurant request took `10.49 s`).

### Known limitations & source notes

- **Missing source docs:** `PRD.md` v1.0, `Project Plan v0.2`, and the standalone BriefReady problem statement were not present in the workspace; existing rules in `src/lib/domain/` and `docs/SUBMISSION.md` were preserved alongside the 2-page UX simplification.
- **Groq TPM quota:** On the `on_demand` tier for `openai/gpt-oss-20b` (`8,000` TPM limit), rapid back-to-back calls without spacing can trigger HTTP `429` (`quota`), during which verification degrades safely (`semantic_check_unavailable`) or returns an honest retry/manual-review error.
- **Full 40-case live eval:** `npm run eval -- dev` was not run end-to-end across all 40 cases in this session.
- **AI assistance:** Original MVP scaffolding and tests were generated with Claude (Anthropic); the UX simplification, project-type auto-suggestion, Groq privacy alignment, and verification updates were implemented with AI coding assistance in this session.

## Layout

```text
src/lib/domain/   pure rules: profile suggestion, evidence, classification, states, risk, readiness, ranking, outputs
src/lib/server/   Groq adapter, prompts, pipeline, rate limit, input schema
src/app/api/      POST /api/analyze, GET /api/config
src/components/   2-page UI (Home + Results, EN/ID)
tests/            unit (Vitest), e2e (Playwright + axe-core), fake server
eval/             40 synthetic cases and evaluation runner
```
