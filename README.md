# BriefReady — ScopeGuard v2.0

**Clarity before commitment.** Paste one client message and turn it into an evidence-backed project brief, human-confirmed decisions, and a modular 8-file Markdown technical spec pack — without letting AI invent scope, prices, deadlines or scores.

## Experience

ScopeGuard is a real two-page web app with a deterministic review core and an explicit **3-Stage AI Role Architecture**:

| Stage | Role | What happens |
|---|---|---|
| **Stage 1 — Audit** | **Forensic Evidence Extractor & Semantic Verifier** | Call 1 extracts verbatim quotes; Call 2 judges whether quoted client wording supports each restated requirement. The model never estimates prices or durations, never invents missing items, and never computes scores, priorities, readiness or character offsets. |
| **Stage 2 — Polish** | **None — Zero AI** | All field states, missing decisions, readiness, risk alerts, priority ranking, questions, brief and checklist are derived by deterministic TypeScript. You clarify open points by hand and lock your tech stack. |
| **Stage 3 — Spec Pack** | **Bounded Solutions Architect** | `specRules.ts` builds a deterministic 8-file Markdown skeleton. When configured, the model may fill engineering detail inside it with strict JSON Schema; every fact line must survive verbatim, every inferred engineering detail must be tagged `[TECH-DEFAULT]`, all active risk IDs and stage roles must remain, and any guardrail violation falls back to the deterministic bundle. |

### Home

Headline, short explanation, large client-message textarea, **Try an example**, privacy/consent notice naming Groq and any configured fallback provider, **Analyse Request**, and an auto-detected project type (`Web Development`, `UI/UX Design`, or `General Project`) that can be changed before analysis. Manual review works without AI or an API key.

### Results — three navigable stages

- **1. Audit** — read-only original message beside the review (stacked on mobile), with click-to-highlight from finding, vague-term and risk cards to the exact UTF-16 span in the immutable source.
  - **Readiness:** deterministic 0–100 score, counts for Confirmed / Unclear / Missing / Blockers, per-group weight breakdown, named blocking fields, and a **Provisional weights** badge for UI/UX and General profiles (Web Development uses the calibrated baseline).
  - **Risk Alerts:** active `RISK-01`–`RISK-08` alerts in the review and in `00-SCOPE-AND-RISKS.md`, with explanation, impact, question to ask and affected fields.
  - **What we found:** Confirmed, Unclear and Missing groups. Confirmed/unclear use exact source quotes; vague wording is highlighted; each question includes its priority rationale.
- **2. Polish** — up to five prioritised, editable questions with rationale; record a clarification separately as *"Your clarification — not client evidence"*; edit the brief and deliverables checklist; lock frontend, backend, database, auth, deployment and integration choices in the **Tech Stack Lock** before pressing **Generate .md Spec Pack**.
- **3. Spec Pack** — the **Spec Workspace** with a sidebar of the 8 `.md` files and per-file `[TECH-DEFAULT]` count badges, Rendered / Raw toggle, Copy File, Download `.md`, and dependency-free client-side Download All `.zip`.
- **Bilingual:** every interface label, heading, explanation, placeholder and error switches instantly between English and Indonesian. The language choice is stored in `localStorage` as `br-lang`; the example follows the selected language.

The 8 generated artifacts are:

1. `AGENTS.md`
2. `00-SCOPE-AND-RISKS.md`
3. `01-MOCKUP-AND-FLOW.md`
4. `02-DATABASE-SCHEMA.md`
5. `03-BACKEND-API.md`
6. `04-FRONTEND-SPEC.md`
7. `05-INTEGRATION-AND-SECURITY.md`
8. `06-DEPLOY-AND-OPS.md`

Facts carry strict provenance tags: `[CONFIRMED]` for validated client evidence, `[CLAIMED]` for unverified claims, `[CLARIFIED]` for user clarification, and `[TECH-DEFAULT]` for inferred engineering defaults. Dependency rules inject cross-file requirements (for example a payment integration produces database transaction tables, webhook signature verification and environment secret entries).

The interface keeps three sources visibly distinct: client evidence (green), user clarification (amber), and free-form edits (blue `edited by you` badge).

## Architecture

```text
Browser (React 19, in-memory session only; immutable source text)
  -> auto-suggests project type (src/lib/domain/profile.ts)
  -> POST /api/analyze { text, profile, language, consent }
       |
Next.js Route Handler (src/app/api/analyze/route.ts)
  -> content-type / size / Zod / consent / sliding-window per-IP rate limit
  -> STAGE 1 Call 1: extraction (Groq, strict JSON Schema, temperature 0)
  -> deterministic quote and claim validation
  -> STAGE 1 Call 2: semantic support check
  -> contextual vague-term check
       |
Browser derivation — STAGE 2, zero AI (src/lib/domain/)
  -> field states -> missing decisions -> readiness / risk alerts / ranking
  -> questions, brief, checklist, tech-stack lock
       |
  -> POST /api/generate-spec { analysis, review, techStack, language }
       |
Next.js Route Handler (src/app/api/generate-spec/route.ts)
  -> Zod request + span re-verification against immutable sourceText + rate limit
  -> deterministic 8-artifact skeleton (src/lib/domain/specRules.ts)
  -> STAGE 3 bounded enrichment (strict JSON Schema, timeout) + post-validation
  -> automatic deterministic fallback if no key, provider failure or guardrail rejection
```

The readiness score, risk alerts, priorities, missing fields and deterministic spec fallback are **not** generated by AI. They come from pure TypeScript rules and produce the same output for the same inputs. The model never supplies offsets, scores, priorities, categories or "Missing" findings.

### Provider fallback and rate limiting

- Primary provider: Groq Chat Completions (`https://api.groq.com/openai/v1/chat/completions`) with strict JSON Schema structured outputs, `temperature: 0`, `max_completion_tokens: 8192` and `reasoning_effort: "low"` for `gpt-oss` models.
- Optional automatic fallback provider: when `FALLBACK_API_KEY` is set, HTTP `429`, `502`, `503`, `504` and timeout errors on the primary trigger exactly one attempt against the fallback endpoint/model. `FALLBACK_BASE_URL` defaults to Groq's OpenAI-compatible endpoint and `FALLBACK_MODEL` defaults to the primary model.
- Rate limiting: a 60-second sliding window. When `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set, `allowRequest()` runs a sorted-set Lua script over Upstash REST so limits coordinate across instances; missing config or any Upstash failure/timeout silently falls back to the per-instance in-memory limiter.
- Stage 3 always returns `Cache-Control: no-store` and never fails generation because of the model: provider errors, rate limits, timeouts or guardrail rejections return the deterministic 8-file bundle.

## Run locally

Requires Node `>=20.19`.

```bash
npm install
cp .env.example .env.local   # set GROQ_API_KEY (optional; manual review and deterministic spec pack work without it)
npm run dev                  # http://localhost:3000
```

Create a key at `https://console.groq.com/keys`. Keys stay server-side.

| Variable | Default | Purpose |
|---|---|---|
| `GROQ_API_KEY` | none | Primary provider key. Optional: without it, analysis falls back to honest manual review and spec generation uses the deterministic bundle. |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Primary model for extraction, semantic verification and bounded Stage 3 enrichment. |
| `GROQ_VERIFY` | `true` | Stage 1 semantic-support check. If `false`, findings stay Unclear. |
| `FALLBACK_API_KEY` | none | Optional fallback provider key; enables one automatic retry on primary 429/502/503/504/timeout. |
| `FALLBACK_BASE_URL` | `https://api.groq.com/openai/v1` | Optional OpenAI-compatible fallback base URL. |
| `FALLBACK_MODEL` | primary model | Optional fallback model. |
| `UPSTASH_REDIS_REST_URL` | none | Optional Upstash Redis REST URL for cross-instance rate limiting. |
| `UPSTASH_REDIS_REST_TOKEN` | none | Optional Upstash Redis REST token. |
| `ANALYSIS_TIMEOUT_MS` / `ANALYSIS_BUDGET_MS` | `30000` / `55000` | Per-call timeout / total analysis budget. |
| `SPEC_TIMEOUT_MS` | `35000` | Stage 3 enrichment timeout before deterministic fallback. |
| `RATE_LIMIT_PER_MINUTE` | `8` | Per-IP analysis requests per minute. |
| `SPEC_RATE_LIMIT_PER_MINUTE` | `4` | Per-IP spec generation requests per minute. |
| `GROQ_BASE_URL` | none | Test-only override. Leave unset in production. |

Checks:

```bash
npm run typecheck
npm test              # Vitest
npm run test:e2e      # Playwright + axe-core (uses local fake provider)
npm run build
```

### API summary

- `POST /api/analyze` — `{ text, profile, language, consent }` → trusted `{ analysis }` from Stage 1 plus deterministic validation metadata. Rate-limited, consent-gated, bilingual error codes, `Cache-Control: no-store`.
- `POST /api/generate-spec` — `{ analysis, review, techStack, language }` → `{ bundle }` with 8 `SpecArtifact` files, `unverifiedCount`, `generator: "ai" | "deterministic"` and optional `model`. Request body is capped at 250 KB; every finding, manual finding and vague-term span is re-verified against the immutable `sourceText`; bad spans are rejected with `400 { error: "bad_request" }`.
- `GET /api/config` — `{ configured, model, verify }`. No secrets.

## Privacy and data processing

- **No accounts, database, or analytics.** An analysis and spec pack live only in React memory and disappear on reload. Only the language preference is stored in browser `localStorage` as `br-lang`.
- **No raw client-message logging.** Server logs contain error codes and sanitised provider diagnostics only, never the message, API key, or model output.
- **AI processing is server-side and consent-gated.** Text is sent to Groq only after the user checks the consent box and submits. Stage 3 enrichment sends the deterministic spec skeleton (which includes confirmed/clarified facts, risks and the locked tech stack) to Groq when a key is configured. The app never exposes provider keys to the browser.
- **Fallback provider:** if the primary returns 429/502/503/504 or times out and a fallback provider is configured, the same request payload is sent to that configured fallback provider so the analysis can complete. No fallback request is made when `FALLBACK_API_KEY` is unset.
- **Retention:** Groq does not train on API inference data and does not retain standard inference requests by default; temporary error/abuse logs of up to 30 days may apply unless Zero Data Retention is enabled in the Groq Console. A configured fallback provider follows its own retention and training policy; check that provider's terms before enabling it. When Upstash Redis is configured, an IP-derived rate-limit key is stored there for the 60-second sliding window.
- **Failure is honest.** Empty input, timeout, invalid AI output and provider/backend failures keep the user's text and offer Retry or manual review. Stage 3 never fakes successful AI enrichment: it returns the deterministic bundle and labels it as such. The app never fakes a successful analysis.
- **Manual review** uses the same deterministic missing-decision rules without AI; it does not claim a readiness score. The offline deterministic spec pack works without any provider key.

## Dependencies

Runtime: `next ^16.5.1`, `react` / `react-dom ^19.3.1`, `zod ^4.6.7`, `server-only ^0.0.1`. No heavy UI library and no ZIP/packaging dependency: the client ZIP writer in `src/lib/zip.ts` is dependency-free (store method, CRC32, UTF-8 headers).

Fonts are self-hosted local `.woff2` files in `src/app/fonts/` (Fraunces, IBM Plex Mono, Public Sans — OFL-1.1) loaded via `next/font/local`, so builds and rendering work offline without fetching Google Fonts. Styling is plain CSS in `src/app/globals.css`.

Development and verification: `typescript 5.9`, `vitest ^5.1.2`, `@playwright/test ^1.63.0`, `@axe-core/playwright ^4.14.1`, `tsx ^4.23.15`.

## Evaluation

`eval/cases.json` contains 40 synthetic cases (24 development, 16 held-out) across five case types and three profiles. Labels are AI-drafted and not yet independently human-reconciled; `heldout` is not independent and should be frozen before tuning.

- `eval/runner.ts` runs each case through the real ScopeGuard pipeline (`analyze()` + deterministic field states) and the plain-LLM baseline, scores precision, recall and field-level macro-F1, and writes `eval/results/summary.json`.
- `eval/baseline.ts` is the plain single-call baseline: one strict JSON-schema call classifies every field as Confirmed / Unclear / Missing with no quote grounding, no deterministic validator, no semantic verifier and no derived-missing rules.
- `eval/metrics.ts` computes per-label and macro precision/recall/F1. Field-level scoring is a proxy for atomic precision/recall.
- Transient provider failures (quota/timeout) are retried with backoff; a ScopeGuard analysis whose semantic verifier was skipped due to quota is retried rather than silently counted as degraded.

```bash
npm run eval                    # all 40 cases -> eval/results/summary.json
npm run eval -- dev             # development split only
npm run eval -- heldout         # held-out split only
npm run eval -- dev --delay 15000
```

`eval/run.ts` remains as a backwards-compatible entry point. `EVAL_DELAY_MS`, `EVAL_CALL_DELAY_MS`, `EVAL_RETRY_MS`, `EVAL_RETRIES` and `EVAL_CASE` are available for pacing/probing live runs.

### Measured dev-split run (`eval/results/summary.json`)

Live run of all **24 development cases** through `eval/runner.ts` (model `openai/gpt-oss-20b`, `prompt-2.0`, 0 failed cases, 299 scored field predictions):

| System | Precision | Recall | Field-level macro-F1 | Accuracy |
|---|---:|---:|---:|---:|
| ScopeGuard pipeline | **62.9%** | **70.3%** | **65.8%** | **84.9%** |
| Plain-LLM baseline | 56.5% | 64.1% | 59.0% | 81.9% |
| Delta | +6.4 pp | +6.2 pp | +6.9 pp | +3.0 pp |

Additional ScopeGuard checks from the same run: exact-evidence span rate **100%**, vague-term recall **100%**, forbidden confirmed statements **0**, and 18 confirmed fields outside the dataset labels (flagged for label/human review). The held-out split was not run; do not report held-out numbers until the synthetic labels are independently reconciled. These are field-level proxy metrics on AI-drafted labels, not human-adjudicated atomic precision/recall.

## Verification and actual results

Verified on Windows:

- **TypeScript:** `npm run typecheck` passes with 0 errors.
- **Unit tests:** `npm test` passes **98/98** across **11 files**: `dates`, `specRules`, `providerFallback`, `rateLimit`, `generateSpec`, `zip`, `eval`, `dataset`, `intelligence`, `analysis`, `pipeline`. The pipeline suite uses the local fake Groq-compatible server.
- **Production build:** `npm run build` succeeds (Next.js 16.5.1, Turbopack) with self-hosted local fonts, so no build-time Google Fonts network fetch is required.
- **Target:** analyses should finish under 10 seconds. The server enforces a total budget via `ANALYSIS_BUDGET_MS`; slow or failed requests fall back to Retry or manual review instead of a fake result.

## Source documents and conflicts

- `PRD.md` v1.0 and `Project Plan v0.2` were **not present** in this workspace. The implementation follows the existing deterministic domain rules/API and the v2.0 product specification in this repository. No missing requirement was invented.
- The earlier README described extra review controls (manual add/remove/restore, NA toggles, review gate, checklist editing). Those were removed to match the approved two-page design. Manual review remains only as an honest fallback when AI analysis fails.
- The app no longer displays "Prototype" or a fictional PRD version chip.
- The client-message original is never edited. Findings, clarifications, question edits, brief edits, checklist state, tech-stack choices and generated specs are stored separately in browser memory.

## Layout

```text
src/app/               Next.js App Router, API routes (analyze, config, generate-spec), local fonts, global CSS
src/components/        App shell, Home, Results (3-stage stepper), SpecWorkspace, session model, UI helpers
src/lib/domain/        pure rules: profile, evidence, dates, states, readiness, risk, ranking, outputs, specRules
src/lib/server/        provider + fallback, prompts, pipeline, spec synthesis/guardrails, spec request, rate limit
src/lib/zip.ts         dependency-free client ZIP writer
src/lib/i18n.ts        EN/ID interface dictionary
tests/                 Vitest unit tests, Playwright E2E, fake provider
eval/                  cases.json, runner.ts, baseline.ts, metrics.ts, results/summary.json
docs/SUBMISSION.md     historical round-2 submission notes
```

## AI assistance

The original MVP scaffolding, tests, fixtures, evaluation cases, Indonesian interface text and base documentation were generated with Claude (Anthropic). The v2.0 phased implementation (3-stage AI roles, deterministic spec rules, provider fallback, Upstash rate limiting, `/api/generate-spec`, bilingual 3-stage UI, Spec Workspace, eval runner/baseline) was implemented with AI coding assistance in this session. Human review is still required before submission or deployment.

## Known limitations

- Groq `on_demand` quota can return HTTP `429`; with no fallback configured the app degrades to an honest retry/manual-review message, while Stage 3 falls back to the deterministic spec bundle.
- If the semantic-support call fails, no finding is promoted to Confirmed; the app shows a limitation notice.
- Stage 3 LLM enrichment is guardrailed (facts preserved verbatim, untagged bullets rejected, risk IDs and stage roles required) but is still model output; rejected or failed enrichment falls back to the deterministic bundle.
- Readiness weights for UI/UX and General profiles are provisional heuristics and are labelled as such.
- Heuristics are English/Indonesian word-list based and can over-downgrade; the date-range parsing handles start/end pairs, but other numeric conflicts rely on the same conservative rules.
- Rate limiting is per server instance unless Upstash Redis is configured; IP extraction trusts proxy headers.
- The content security policy allows inline styles/scripts as required by this Next.js setup.
- Prompt injection resistance is tested for specific cases and cannot be guaranteed.
- Evaluation labels are synthetic and AI-drafted; field-level metrics are a proxy, not human-adjudicated atomic precision/recall. See the evaluation section for the measured split and caveats.
