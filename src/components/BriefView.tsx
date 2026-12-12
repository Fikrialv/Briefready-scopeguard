"use client";
import type { Derived, Session } from "./session";
import { CopyButton, Notice, useT } from "./ui";

export function BriefView({ session, d, update }: { session: Session; d: Derived; update: (fn: (s: Session) => Session) => void }) {
  const { t } = useT();
  const edit = session.brief;
  const text = edit?.text ?? d.brief;
  const outdated = !!edit && edit.base !== d.brief;
  return (
    <section id="brief-section" aria-labelledby="brief-heading" className="space-y-3 border-t border-line pt-6">
      <header>
        <h2 id="brief-heading" className="h2">{t("briefTitle")} {edit && <span className="ml-2 rounded border border-line bg-canvas px-1.5 py-0.5 text-xs font-bold">{t("edited")}</span>}</h2>
        <p className="hint">{t("briefHelp")}</p>
      </header>
      {outdated && (
        <Notice tone="warn" role="status">
          <p>{t("briefStale")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => update((s) => ({ ...s, brief: null, reviewed: false }))}>{t("rebuild")}</button>
            <button type="button" className="btn" onClick={() => update((s) => ({ ...s, brief: { text, base: d.brief } }))}>{t("keepMine")}</button>
          </div>
        </Notice>
      )}
      <textarea aria-label={t("briefTitle")} data-testid="brief" className="input min-h-[28rem] font-mono !text-[13px] leading-6" value={text}
        onChange={(e) => update((s) => ({ ...s, brief: { text: e.target.value, base: s.brief?.base ?? d.brief } }))} />
      <div className="flex flex-wrap items-center gap-3">
        <CopyButton primary disabled={!session.reviewed} label={t("copyBrief")} text={() => text} />
        {!session.reviewed && <span className="hint">{t("gateHint")}</span>}
      </div>
    </section>
  );
}
