"use client";
import { AlertTriangle, CheckCircle2, CircleDashed, HelpCircle, OctagonX } from "lucide-react";
import { GROUP_LABELS } from "@/lib/domain/catalog";
import { RANKING_VERSION } from "@/lib/domain/ranking";
import { READINESS_VERSION } from "@/lib/domain/readiness";
import { RISK_VERSION } from "@/lib/domain/risk";
import type { Derived } from "./session";
import { Notice, useT } from "./ui";

const LOOK = {
  ready: [CheckCircle2, "text-green-800 bg-green-50 border-green-700/30"],
  needs_clarification: [HelpCircle, "text-amber-900 bg-amber-50 border-amber-700/30"],
  blocked: [OctagonX, "text-red-800 bg-red-50 border-red-700/30"],
  not_assessed: [CircleDashed, "text-muted bg-canvas border-line"],
} as const;

export function BeforeYouStart({ d }: { d: Derived }) {
  const { t, lang } = useT();
  const r = d.readiness;
  const [Icon, tone] = LOOK[r.status];

  return (
    <section className="card space-y-3" aria-labelledby="before-you-start" id="before-you-start-section">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="before-you-start" className="h2">{t("beforeYouStart")}</h2>
          <p className="hint">{t("scoreNote")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {r.score !== null && (
            <p className="text-2xl font-extrabold tabular-nums" data-testid="score">
              {Math.floor(r.score)}
              <span className="text-sm font-semibold text-muted">/100</span>
            </p>
          )}
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-bold ${tone}`} data-testid="readiness-status">
            <Icon aria-hidden className="size-4" />
            {t(`status_${r.status}`)}
          </span>
        </div>
      </div>

      {r.blockers.length > 0 && (
        <p className="text-sm">
          <span className="font-semibold text-red-800">{t("blockers")}: </span>
          <span>{r.blockers.map((b) => b.def.label[lang]).join(", ")}</span>
        </p>
      )}

      {d.risks.length > 0 ? (
        <ul className="space-y-1.5" aria-label={t("risks")}>
          {d.risks.slice(0, 3).map((x, i) => (
            <li key={x.ruleId} className="flex items-start gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-sm" data-testid="risk">
              <AlertTriangle aria-hidden className={`mt-0.5 size-4 shrink-0 ${x.severity === "high" ? "text-red-800" : "text-amber-900"}`} />
              <div className="min-w-0 flex-1">
                <span className="font-semibold">{i + 1}. {x.title[lang]}</span>
                <span className="text-muted"> — {x.impact[lang]}</span>
              </div>
              <span className="shrink-0 text-xs font-bold text-muted">{t(`sev_${x.severity}`)}</span>
            </li>
          ))}
          {d.risks.length > 3 && (
            <li className="hint">+{d.risks.length - 3} {t("risks").toLowerCase()}</li>
          )}
        </ul>
      ) : (
        <p className="hint">{t("noRisks")}</p>
      )}

      <details className="border-t border-line pt-2.5">
        <summary className="cursor-pointer text-sm font-semibold text-brand">{t("summaryDetails")}</summary>
        <div className="mt-3 space-y-4 text-sm">
          {r.heuristic && <p className="hint">{t("heuristic")}</p>}
          {r.groups.length > 0 && (
            <div>
              <p className="font-semibold">{t("readiness")} <span className="text-xs font-normal text-muted">({READINESS_VERSION})</span></p>
              <table className="mt-1.5 w-full text-sm">
                <thead>
                  <tr className="text-left text-muted">
                    <th className="py-1 font-semibold" />
                    <th className="font-semibold">{t("weight")}</th>
                    <th className="font-semibold">{t("coverage")}</th>
                  </tr>
                </thead>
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
            </div>
          )}

          {d.risks.length > 0 && (
            <div>
              <p className="font-semibold">{t("risks")} <span className="text-xs font-normal text-muted">({RISK_VERSION})</span></p>
              <ul className="mt-1.5 space-y-1.5">
                {d.risks.map((x, i) => (
                  <li key={x.ruleId} className="rounded-lg border border-line p-2.5">
                    <p className="font-semibold">{i + 1}. {x.title[lang]} · {t(`sev_${x.severity}`)}</p>
                    <p className="text-muted">{x.explanation[lang]}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <p className="font-semibold">{t("ranking")} <span className="text-xs font-normal text-muted">({RANKING_VERSION})</span></p>
            <p className="hint">{t("rankingHelp")}</p>
            {d.graphError && <Notice tone="warn">{t("graphError")}</Notice>}
            <ol className="mt-1.5 divide-y divide-line">
              {!d.graphError && d.ranked.slice(0, 6).map((x) => (
                <li key={x.state.def.id} className="py-1.5" data-testid="ranked">
                  <p className="flex justify-between gap-2 font-medium">
                    <span>{x.state.def.label[lang]}</span>
                    <span className="tabular-nums">{t("priority")} {x.priority}</span>
                  </p>
                  <p className="text-xs text-muted">
                    3×{x.critical} {t("critical")} + {x.impact} {t("impact")} + {x.reach} {t("reach")}
                    {x.downstream.length > 0 && <> → {x.downstream.map((id) => d.states.find((s) => s.def.id === id)?.def.label[lang]).join(", ")}</>}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </details>
    </section>
  );
}
