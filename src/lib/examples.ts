import type { Lang, Profile } from "./domain/types";

/** One synthetic example per interface language. */
export const EXAMPLE: Record<Lang, { text: string; profile: Profile }> = {
  en: { text: "Build a modern, simple website ASAP.", profile: "web" },
  id: { text: "Buat website modern, simple secepatnya.", profile: "web" },
};
