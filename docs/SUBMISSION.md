# BriefReady – ScopeGuard: Round 2 documentation

Fill every **[TEAM]** marker before submitting.

## 1. Product overview
ScopeGuard is a web tool that turns one pasted client request into an evidence-backed, editable project brief. It labels each point Confirmed, Unclear or Missing, quotes the client's words, flags vague wording, drafts a brief and checklist, and proposes at most five questions. It does not approve projects, send messages, write contracts or give legal advice.

## 2. Problem and target users
Freelance web developers, UI/UX designers and small agencies receive requests such as "Build a modern website quickly" that leave pages, functions, content ownership, deadline and "done" undefined. Guessing them leads to wrong quotes and scope creep.

The Round 1 proposal reports six practitioners (small, non-representative, self-reported). The proposal also notes that recruitment method, dates and consent records are not yet documented. **[TEAM]** document them or remove the figures.

## 3. Workflow
1. Paste a message on Home, confirm or adjust the auto-suggested project type (`Web Development`, `UI/UX Design`, or `General Project`), accept the Groq privacy notice, and press **Analyse Request**.
2. On Results (original message retained beside the review on desktop, stacked on mobile), inspect **What we found** — combining documentation readiness, critical blockers, scope risks (with optional expandable score/risk/order details), `Confirmed`, `Unclear`, `Vague wording`, `Missing decisions`, and `Needs manual review`.
3. Select any finding to highlight its quote, remove wrong findings, add missed ones from exact source text, or mark fields not applicable.
4. Edit and copy **Questions to ask your client** (max 5), and record client answers as *your* clarifications.
5. Edit **Your project brief** and **Deliverables checklist**, tick the review confirmation checkbox, and copy.

Copying stays disabled until the user ticks the review box, and any change to the review unticks it.

## 4. Architecture

```
Browser (React, in-memory session)
   │  POST /api/analyze {text, profile, language, consent}
   ▼
Route handler: content type, size, schema, rate limit
   ▼
Pipeline ── call 1: extraction (structured JSON, no tools) ──► Groq
   │         Zod schema → evidence validator → meaning rules
   │         call 2: support check (quote vs claim) ─────────► Groq
   │         vague-term backstop → trusted Analysis
   ▼
Browser derives, with the same pure TypeScript: field states → missing
decisions → readiness, risks, ranking → questions, brief, checklist
```

The model never supplies offsets, scores, priorities, categories or "Missing" findings.

## 5. Technical decisions
| Decision | Reason | Trade-off |
|---|---|---|
| Two model calls | A matching quote does not prove support | Double quota and latency |
| Exact substring matching only | No fabricated or "repaired" evidence | A slightly misquoted true finding goes to manual review |
| Rules can only downgrade | Safer than promoting | Some true items show as Unclear |
| Missing is computed, not generated | Cannot invent a requirement | Limited to the field catalog |
| Drafts derived from review state | No stale scores | An edited brief needs an explicit rebuild |
| No database or login | Privacy, scope | Reload clears the session |
| Contradictions always get a question | Deadline conflicts could fall outside the top five | A deviation from pure priority order |

## 6. Groq model and configuration
- Model: `openai/gpt-oss-20b` (default, set by `GROQ_MODEL`). **No cross-provider benchmark was run**; Groq was retained as already integrated in `.env.local` and `src/lib/server/provider.ts`. **[TEAM]**
- Provider: Groq Chat Completions API (`https://api.groq.com/openai/v1/chat/completions`) using strict JSON Schema structured outputs generated from Zod (`reasoning_effort: "low"` for `gpt-oss` models, `temperature: 0`).
- Temperature and thinking settings: model defaults.
- At most one retry per call for timeouts, 5xx and unusable output; no retry on quota or configuration errors.
- Prompt version `prompt-1.0` in `src/lib/server/prompt.ts`.

## 7. API
### `POST /api/analyze`
Request: `{ "text": string (1–8000 UTF-16 units), "profile": "web"|"uiux"|"general", "language": "en"|"id", "consent": true }`

Success `200`: `{ "analysis": { requestId, profile, language, sourceText, mode, findings[], rejected[], vagueTerms[], applicability, questionDrafts, limitations[], model } }`
Each finding: `{ id, fieldId, category, statement, status, evidence: { quote, start, end }, note, flags[], provenance }`.

Errors `{ "error": code }`: 400 `bad_request`, `bad_profile`, `consent_required`, `input_empty`; 413 `input_too_long`; 415; 422 `refused`; 429 `rate_limited`, `quota`; 502 `provider_error`, `invalid_response`; 503 `config_missing`, `config_invalid`; 504 `timeout`.

Missing decisions, questions, risk and readiness are derived in the browser from this response, so the shape differs from the illustrative schema in the brief.

### `GET /api/config`
`{ "configured": boolean, "model": string, "verify": boolean }`. No secrets.

## 8. Libraries
| Package | Version | Licence |
|---|---|---|
| next | 16.5.1 | MIT |
| react, react-dom | 19.3.1 | MIT |
| Groq API | Hosted API | Provider terms apply |
| zod | 4.6.7 | MIT |
| lucide-react | 1.90.0 | ISC |
| @fontsource-variable/plus-jakarta-sans | 5.3.1 | OFL-1.1 |
| server-only | 0.0.1 | MIT |
| tailwindcss, @tailwindcss/postcss | 4.3.5 | MIT |
| typescript | 5.9.3 | Apache-2.0 |
| vitest | 5.1.2 | MIT |
| @playwright/test | 1.63.0 | Apache-2.0 |
| @axe-core/playwright | 4.14.1 | MPL-2.0 |
| tsx | 4.23.15 | MIT |

## 9. Data handling and privacy
- The app has no database, accounts or analytics. Analyses live in browser memory and disappear on reload. Only the language choice is stored in the browser.
- Request text and model output are never logged by the app; only error codes and sanitized provider diagnostics are.
- Text is sent to Groq (`api.groq.com`) only after the user ticks consent and presses Analyse Request.
- Provider terms: Groq does not train models on API inference data and does not retain standard inference requests by default (temporary reliability/abuse logging up to 30 days may apply unless Zero Data Retention is enabled in Groq Console). Users should remove passwords, credentials and personal or confidential details.
- The hosting provider keeps its own request metadata logs.

## 10. Evidence validation
For every model finding, in order:
1. Field id must exist in the profile's catalog; category comes from the catalog.
2. The quote must be an exact, whole-word substring. Offsets (UTF-16) are computed by the server.
3. Numbers in the claim must appear in the quote.
4. Commonly invented features (login, payment, dashboard and others) must be named in the same sentence.
5. A negated source with a positive claim is rejected.
6. Conditions, hedges, alternatives, vague words and conflicting dates or counts force Unclear.
7. A second model call judges support: unsupported → rejected; partial or unavailable → Unclear.

Rejected items are shown under "Needs manual review" and used nowhere. For repeated phrases the model names the occurrence; if meanings differ between occurrences the finding is Unclear.

**Limits:** steps 3–6 are English/Indonesian word-list heuristics, and step 7 is the same model judging itself. Neither guarantees correctness.

### Scope intelligence
- **I1 Risk** (`risk-rules-1.0`): RISK-01 to RISK-08, fired by unresolved decisions in context.
- **I2 Readiness** (`readiness-1.0`): Confirmed or clarified = 1, Unclear = 0.5, Missing = 0; weighted by the proposal's group weights over applicable groups. Any open critical field → Blocked; else ≥ 80 → Ready for review. UI/UX and General reuse the Web weights and are labelled provisional.
- **I3 Ranking** (`ranking-1.0`): `3 × critical + impact + min(3, reach)` over a validated acyclic graph; ties by field id. Impact values are hand-set and uncalibrated. Two were adjusted during development (objective lowered, deadline raised) so the proposal's "modern, simple website ASAP" example asks for the date.

## 11. Testing and actual results
Measured on 12 December 2026 in the development environment:

| Suite | Result |
|---|---|
| TypeScript check (`tsc --noEmit`) | passes |
| Vitest (`npm test`) | 63 / 63 pass |
| Playwright (`PW_CHANNEL=chrome npm run test:e2e`) | 12 / 12 pass |
| Production build (`npm run build`) | passes |
| Live Groq check (6 core scenarios, 15s spacing) | 6 / 6 pass (`3.51s`–`10.49s` latency, all quotes valid) |

All automated Vitest/Playwright AI responses use **hand-written fixtures served by a fake endpoint** (`tests/fake/gemini.ts`). They test the software's handling, not Groq's accuracy.

The accessibility test reports no serious or critical axe violations on Home and Results; it is not a full accessibility audit, and no screen-reader testing was done.

**Not measured:** full 40-case extraction precision or recall, classification F1, cost, usability, user testing, plain-LLM and manual baselines.

### Evaluation set
`eval/cases.json` has 40 synthetic cases (24 development, 16 held out), five types across three profiles. Labels were drafted by the AI assistant that also wrote the rules, so the held-out set is **not independent**. Before reporting any number: **[TEAM]** two members relabel and reconcile, then freeze the held-out set. The runner scores at field level, which is a proxy for the atomic precision and recall targets in the proposal.

## 12. Known limitations
- On Groq's `on_demand` tier for `openai/gpt-oss-20b` (8,000 TPM limit), rapid consecutive requests can hit HTTP 429 rate limits.
- Only English and Indonesian heuristics. Other languages rely on the model.
- Heuristics can over-downgrade (for example a start date and an end date extracted separately look like a conflict).
- Explanations stay in the language of the analysis until re-run.
- Rate limiting is per server instance and can be bypassed outside a trusted proxy.
- The content security policy allows inline scripts, as required by this Next.js setup.
- Prompt injection resistance is tested for specific cases and cannot be guaranteed.
- One request at a time; no file upload, PDF export or reload persistence.

**Planned, not built:** more profiles, practitioner calibration of weights, baseline comparison.

## 13. Deployment URL
**[TEAM]** not deployed yet.

## 14. GitHub repository
**[TEAM]** not pushed yet.

## 15. Team contributions
**Proposed allocation, not a record of completed work.** Replace with what each person actually did.

| Member | Proposed responsibility |
|---|---|
| **[TEAM]** name 1, Full-stack and product lead | Architecture, frontend, backend, API, deployment, GitHub |
| **[TEAM]** name 2, AI and intelligence engineer | Groq integration, prompts, extraction, evidence, classification, detection |
| **[TEAM]** name 3, QA, research and UX | UX evaluation, dataset review, tests, error states, user testing, documentation |

## 16. AI assistance and external services
- **The initial MVP application code, tests, fixtures, evaluation cases and labels, interface text (including Indonesian) and base documentation were generated with Claude (Anthropic)**, and the 2-page UX simplification, project-type auto-suggestion, Groq privacy alignment, and test updates were implemented with AI coding assistance in this session. **[TEAM]** review the code, describe your own changes, and check that the competition rules allow this level of AI assistance.
- External services: Groq API (`api.groq.com`) at run time; GitHub and Vercel if used.
- No competitor code was supplied or copied in. The proposal names ScopeSeal as related prior art.

## Differences from the Round 1 proposal
- I1–I3 are built now (surfaced inside "What we found"); the proposal scheduled them for Round 3. **[TEAM]** check this is acceptable.
- Groq (`openai/gpt-oss-20b`) was retained without a cross-provider Gemini/OpenAI benchmark.
- The contradiction rule in question selection is new.
