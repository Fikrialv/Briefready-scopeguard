/**
 * Field-level evaluation against eval/cases.json using the real pipeline.
 *   GROQ_API_KEY=... npm run eval -- dev
 * Run `heldout` only after tuning is frozen.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import Module from "node:module";
import { isValidSpan } from "../src/lib/domain/evidence";
import { fieldStates } from "../src/lib/domain/state";
import { emptyReview, type Lang, type Profile } from "../src/lib/domain/types";
import { macroF1, type Label } from "./metrics";

// "server-only" is a Next.js build guard; outside Next it must resolve to nothing.
const load = (Module as unknown as { _load: (r: string, ...a: unknown[]) => unknown })._load;
(Module as unknown as { _load: unknown })._load = function (this: unknown, request: string, ...rest: unknown[]) {
  return request === "server-only" ? {} : load.call(this, request, ...rest);
};

interface Case { id: string; split: string; profile: Profile; language: Lang; text: string; confirmed: string[]; unclear: string[]; vague: string[]; forbidden: string; }

async function main() {
  const split = process.argv[2] ?? "dev";
  const { cases } = JSON.parse(readFileSync("eval/cases.json", "utf8")) as { cases: Case[] };
  const { analyze, modelName } = await import("../src/lib/server/pipeline");
  const delay = Number(process.env.EVAL_DELAY_MS ?? 15000); // two calls per case; mind provider rate limits

  const pairs: [Label, Label][] = [];
  const rows: object[] = [];
  let evidence = 0, exact = 0, vagueHit = 0, vagueAll = 0, forbidden = 0, unsupported = 0, failed = 0;

  for (const c of cases.filter((x) => x.split === split)) {
    try {
      const a = await analyze(c.text, c.profile, c.language);
      const states = fieldStates(a, emptyReview());
      for (const s of states) {
        const expected: Label | null = c.confirmed.includes(s.def.id) ? "confirmed" : c.unclear.includes(s.def.id) ? "unclear" : s.status === "na" ? null : "missing";
        if (expected) pairs.push([expected, s.status === "na" ? "missing" : (s.status as Label)]);
      }
      for (const f of a.findings) { evidence++; if (isValidSpan(c.text, f.evidence)) exact++; }
      const found = a.vagueTerms.map((v) => v.evidence.quote.toLowerCase());
      vagueAll += c.vague.length;
      vagueHit += c.vague.filter((v) => found.some((f) => f.includes(v.toLowerCase()))).length;
      const confirmed = a.findings.filter((f) => f.status === "confirmed");
      const invented = c.forbidden ? confirmed.filter((f) => new RegExp(c.forbidden, "i").test(f.statement)) : [];
      const extra = states.filter((s) => s.status === "confirmed" && !c.confirmed.includes(s.def.id)).map((s) => s.def.id);
      forbidden += invented.length;
      unsupported += extra.length;
      rows.push({ id: c.id, confirmedNotInLabels: extra, forbidden: invented.map((f) => f.statement), got: Object.fromEntries(states.filter((s) => s.status !== "na").map((s) => [s.def.id, s.status])) });
      console.log(c.id, "ok", extra.length ? `check: ${extra.join(",")}` : "");
    } catch (e) {
      failed++;
      console.log(c.id, "FAILED", (e as Error).message);
    }
    await new Promise((r) => setTimeout(r, delay));
  }

  const summary = {
    split, model: modelName(), at: new Date().toISOString(), cases: rows.length, failed,
    fieldLevel: macroF1(pairs), exactEvidenceRate: evidence ? exact / evidence : null,
    vagueRecall: vagueAll ? vagueHit / vagueAll : null,
    confirmedFieldsNotInLabels: unsupported, forbiddenConfirmedStatements: forbidden,
    note: "Field-level proxy, not atomic precision/recall. Labels need human review; 'confirmedNotInLabels' needs a human semantic check.",
  };
  mkdirSync("eval/results", { recursive: true });
  const file = `eval/results/${split}-${Date.now()}.json`;
  writeFileSync(file, JSON.stringify({ summary, rows }, null, 2));
  console.log(summary, `\nSaved ${file}`);
}
main();
