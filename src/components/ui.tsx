"use client";
import { createContext, useContext } from "react";
import { DICT, type Key } from "@/lib/i18n";
import type { Lang } from "@/lib/domain/types";

export const LangContext = createContext<Lang>("en");
export function useT() {
  const lang = useContext(LangContext);
  return { lang, t: (k: Key) => DICT[lang][k] };
}

/** Clipboard first; hidden textarea fallback for browsers that deny the async API. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export function EditedBadge() {
  const { t } = useT();
  return <span className="edited-badge">{t("edited")}</span>;
}
