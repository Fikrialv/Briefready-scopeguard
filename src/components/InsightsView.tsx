"use client";
import { AlertTriangle, CheckCircle2, CircleDashed, HelpCircle, OctagonX } from "lucide-react";
import { GROUP_LABELS } from "@/lib/domain/catalog";
import { RANKING_VERSION } from "@/lib/domain/ranking";
import { READINESS_VERSION } from "@/lib/domain/readiness";
import { RISK_VERSION } from "@/lib/domain/risk";
import type { Derived } from "./session";
import { Notice, useT } from "./ui";

const LOOK = {
  ready: [CheckCircle2, "text-green-800"], needs_clarification: [HelpCircle, "text-amber-900"],
  blocked: [OctagonX, "text-red-800"], not_assessed: [CircleDashed, "text-muted"],
} as const;

export function InsightsView({ d }: { d: Derived }) {
  const { t, lang } = useT();
  const r = d.readiness;
  const [Icon, tone] = LOOK[r.status];
  return (
    <div className="space-y-4">
      <section className="card" aria-labelledby="readiness">
        <h3 id="readiness" className="h2">{t("readiness")}</h3>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          {r.score !== null && <p className="text-4xl font-extrabold tabular-nums" data-testid="score">{Math.floor(r.score)}<span className="text-lg text-muted">/100</span></p>}
          <p className={`flex items-center gap-2 text-lg font-bold ${tone}`} data-testid="readiness-status"><Icon aria-hidden className="size-5" />{t(`status_${r.status}`)}</p>
        </div>
        <p className="hint mt-1">{t("scoreNote")} <span className="text-xs">({READINESS_VERSION})</span></p>
        {r.heuristic && <p className="hint">{t("heuristic")}</p>}
        {r.groups.length > 0 && (
          <table className="mt-3 w-full text-sm">
            <thead><tr className="text-left text-muted"><th className="py-1 font-semibold" /><th className="font-semibold">{t("weight")}</th><th className="font-semibold">{t("coverage")}</th></tr></thead>
            <tbody>
              {r.groups.map((g) => (
                <tr key={g.group} className="border-t border-line">
                  <th scope="row" className="py-1.5 pr-2 text-left font-medium">{GROUP_LABELS[g.group][lang]}</th>
                  <td className="tabular-nums">{g.weight}</td>
                  <td className="tabular-nums">{Math.floor(g.score * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {r.blockers.length > 0 && (
          <div className="mt-3">
            <p className="text-sm font-bold">{t("blockers")}</p>
            <p className="text-sm">{r.blockers.map((b) => b.def.label[lang]).join(", ")}</p>
          </div>
        )}
      </section>

      <section aria-labelledby="risks">
        <h3 id="risks" className="h2">{t("risks")} <span className="text-muted">({d.risks.length})</span></h3>
        <p className="text-xs text-muted">{RISK_VERSION}</p>
        {!d.risks.length && <p className="hint">{t("noRisks")}</p>}
        <ul className="mt-2 space-y-2">
          {d.risks.map((x) => (
            <li key={x.ruleId} className="card" data-testid="risk">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{x.title[lang]}</p>
                <span className="flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs font-bold"><AlertTriangle aria-hidden className="size-3.5" />{x.ruleId} · {t(`sev_${x.severity}`)}</span>
              </div>
              <p className="mt-1 text-sm">{x.explanation[lang]}</p>
              <p className="text-sm"><span className="font-semibold">{t("impactLabel")}: </span>{x.impact[lang]}</p>
              <p className="text-sm"><span className="font-semibold">{t("question")}: </span>{x.question[lang]}</p>
              <p className="hint">{x.fieldIds.map((id) => d.states.find((s) => s.def.id === id)?.def.label[lang]).join(", ")}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="card" aria-labelledby="ranking">
        <h3 id="ranking" className="h2">{t("ranking")}</h3>
        <p className="hint">{t("rankingHelp")} <span className="text-xs">({RANKING_VERSION})</span></p>
        {d.graphError && <Notice tone="warn">{t("graphError")}</Notice>}
        <ol className="mt-2 divide-y divide-line">
          {!d.graphError && d.ranked.map((x) => (
            <li key={x.state.def.id} className="py-2 text-sm" data-testid="ranked">
              <p className="flex justify-between gap-2 font-semibold"><span>{x.state.def.label[lang]}</span><span className="tabular-nums">{t("priority")} {x.priority}</span></p>
              <p className="text-muted">3×{x.critical} {t("critical")} + {x.impact} {t("impact")} + {x.reach} {t("reach")}
                {x.downstream.length > 0 && <> → {x.downstream.map((id) => d.states.find((s) => s.def.id === id)?.def.label[lang]).join(", ")}</>}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
