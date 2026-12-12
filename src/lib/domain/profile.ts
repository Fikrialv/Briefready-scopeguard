import type { Profile } from "./types";

const UIUX_STRONG = [
  /\bui\s*\/?\s*ux\b/i,
  /\bux\s*\/?\s*ui\b/i,
  /\b(wireframe|wireframes|prototype|prototyping|figma|sketch|adobe\s*xd|mockup|mockups|design\s*system)\b/i,
  /\b(user\s*flows?|screen\s*flows?|app\s*screens?|screens?\s+redesign|redesign\b.*\bscreens?)\b/i,
  /\b(usability|user\s*research|information\s*architecture|interaction\s*design|interface\s*design)\b/i,
  /\b(desain\s*(?:ui|ux|antarmuka|aplikasi|tampilan)|prototipe|alur\s*pengguna|layar\s*aplikasi)\b/i,
];

const UIUX_SOFT = [
  /\b(redesign|screens?|flows?|typography|visual\s*design|brand\s*ui)\b/i,
  /\b(tampilan|layar|tata\s*letak)\b/i,
];

const WEB_STRONG = [
  /\b(website|web\s*site|web\s*app|webapp|web\s*page|webpage|landing\s*page)\b/i,
  /\b(five|four|three|two|six|seven|eight|ten|\d+)[ -]page\b/i,
  /\b(wordpress|shopify|webflow|next\.?js|react|html|css|cms|hosting|domain|seo)\b/i,
  /\b(online\s*(?:store|shop|reservations?|booking)|e-?commerce)\b/i,
  /\b(situs\s*web|halaman\s*web|toko\s*online|buatkan\s*web(?:site)?)\b/i,
];

const WEB_SOFT = [
  /\b(pages?|site|contact\s*form|payment\s*gateway|checkout|halaman)\b/i,
];

function scoreMatches(text: string, strong: RegExp[], soft: RegExp[]): number {
  let score = 0;
  for (const re of strong) if (re.test(text)) score += 2;
  for (const re of soft) if (re.test(text)) score += 1;
  return score;
}

/** Deterministic project-type suggestion from message wording; user confirmation always overrides. */
export function suggestProfile(text: string): Profile {
  const trimmed = text.trim();
  if (!trimmed) return "web";

  const uiux = scoreMatches(trimmed, UIUX_STRONG, UIUX_SOFT);
  const web = scoreMatches(trimmed, WEB_STRONG, WEB_SOFT);

  if (uiux > web && uiux >= 2) return "uiux";
  if (web >= 2 && web >= uiux) return "web";
  if (uiux > 0 && web === 0) return "uiux";
  if (web > 0 && uiux === 0) return "web";
  return "general";
}
