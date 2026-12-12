"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { visibleItems, type Derived, type Session } from "./session";
import { CopyButton, StatusBadge, useT } from "./ui";

interface Row { id: string; title: string; description: string; checked: boolean; status: Parameters<typeof StatusBadge>[0]["status"]; related?: string; }

export function ChecklistView({ session, d, update }: { session: Session; d: Derived; update: (fn: (s: Session) => Session) => void }) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const derived = visibleItems(session, d.checklist);
  const manual: Row[] = session.manualItems
    .filter((m) => !session.items[m.id]?.removed)
    .map((m) => ({ ...m, ...session.items[m.id], title: session.items[m.id]?.title ?? m.title, description: session.items[m.id]?.description ?? m.description, checked: !!session.items[m.id]?.checked, status: "manual" as const }));
  const confirmed: Row[] = derived.filter((i) => i.group === "confirmed");
  const clarify: Row[] = derived.filter((i) => i.group === "clarify");
  const patch = (id: string, change: Session["items"][string]) => update((s) => ({ ...s, items: { ...s.items, [id]: { ...s.items[id], ...change } } }));

  const groups: [string, Row[], string?][] = [
    [t("groupConfirmed"), confirmed],
    [t("groupClarify"), clarify, t("clarifyWarning")],
    [t("addedManually"), manual],
  ];
  const asText = () => groups.filter(([, rows]) => rows.length)
    .map(([title, rows, warning]) => `${title}${warning ? ` — ${warning}` : ""}\n${rows.map((r) => `[${r.checked ? "x" : " "}] ${r.title}${r.description ? ` — ${r.description}` : ""}`).join("\n")}`)
    .join("\n\n");

  return (
    <section id="checklist-section" aria-labelledby="checklist-heading" className="space-y-4 border-t border-line pt-6">
      <h2 id="checklist-heading" className="h2">{t("checklistTitle")}</h2>
      {groups.map(([title, rows, warning], index) => (index === 2 && !rows.length ? null : (
        <section key={title} data-testid={`checklist-${index}`}>
          <h3 className="font-bold">{title} <span className="text-muted">({rows.length})</span></h3>
          {warning && <p className="text-sm font-semibold text-amber-900">{warning}</p>}
          {!rows.length && <p className="hint">{t("emptyList")}</p>}
          <ul className="mt-2 space-y-2">
            {rows.map((r) => (
              <li key={r.id} className={`card ${index === 1 ? "border-dashed" : ""}`}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" className="mt-3 size-4 shrink-0 accent-brand" aria-label={`${t("done")}: ${r.title}`} checked={r.checked} onChange={(e) => patch(r.id, { checked: e.target.checked })} />
                  <div className="min-w-0 flex-1 space-y-2">
                    <input aria-label={t("taskName")} className="input font-semibold" value={r.title} onChange={(e) => patch(r.id, { title: e.target.value })} />
                    <textarea aria-label={`${t("description")}: ${r.title}`} className="input field-sizing-content" rows={2} value={r.description} onChange={(e) => patch(r.id, { description: e.target.value })} />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-2"><StatusBadge status={r.status} />{r.related && <span className="text-xs text-muted">{t("relatedTo")}: {r.related}</span>}</span>
                      <button type="button" className="btn btn-quiet !text-muted" aria-label={`${t("deleteItem")}: ${r.title}`} onClick={() => patch(r.id, { removed: true })}><Trash2 aria-hidden className="size-3.5" />{t("deleteItem")}</button>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )))}

      <form className="card space-y-2" onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        update((s) => ({ ...s, manualItems: [...s.manualItems, { id: `x-${s.manualItems.length + 1}`, title: name.trim(), description: desc.trim() }] }));
        setName(""); setDesc("");
      }}>
        <label htmlFor="item-name" className="label">{t("newItemName")}</label>
        <input id="item-name" className="input" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="item-desc" className="label">{t("newItemDesc")}</label>
        <input id="item-desc" className="input" value={desc} maxLength={500} onChange={(e) => setDesc(e.target.value)} />
        <button type="submit" className="btn" disabled={!name.trim()}><Plus aria-hidden className="size-4" />{t("addItem")}</button>
      </form>

      <div className="flex flex-wrap items-center gap-3">
        <CopyButton primary disabled={!session.reviewed} label={t("copyChecklist")} text={asText} />
        {!session.reviewed && <span className="hint">{t("gateHint")}</span>}
      </div>
    </section>
  );
}
