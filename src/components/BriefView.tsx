"use client";
import type { Derived, Session } from "./session";
import { CopyButton, Notice, ReviewGate, useT } from "./ui";

export function BriefView({ session, d, update }: { session: Session; d: Derived; update: (fn: (s: Session) => Session) => void }) {
  const { t } = useT();
  const edit = session.brief;
  const text = edit?.text ?? d.brief;
  const outdated = !!edit && edit.base !== d.brief;
  return (
    <div className="space-y-3">
      <header>
        <h3 className="h2">{t("briefTitle")} {edit && <span className="ml-2 rounded border border-line bg-canvas px-1.5 py-0.5 text-xs font-bold">{t("edited")}</span>}</h3>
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
      <ReviewGate reviewed={session.reviewed} onChange={(reviewed) => update((s) => ({ ...s, reviewed }))} />
      <div className="flex flex-wrap gap-2">
        <CopyButton primary disabled={!session.reviewed} label={t("copyBrief")} text={() => text} />
      </div>
    </div>
  );
}
