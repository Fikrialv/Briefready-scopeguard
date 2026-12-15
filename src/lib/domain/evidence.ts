import { dateMentionsIn, dateRoleIn, dateRoleNear, type DateRole } from "./text";
import type { Span } from "./types";

const WORD = /[\p{L}\p{N}]/u;

/** All exact, word-boundary-respecting occurrences of `quote`. No fuzzy matching, by design. */
export function occurrences(source: string, quote: string): Span[] {
  const out: Span[] = [];
  if (!quote || !quote.trim()) return out;
  for (let i = source.indexOf(quote); i !== -1; i = source.indexOf(quote, i + 1)) {
    const end = i + quote.length;
    const cutsLeft = WORD.test(quote[0]) && i > 0 && WORD.test(source[i - 1]);
    const cutsRight = WORD.test(quote[quote.length - 1]) && end < source.length && WORD.test(source[end]);
    if (!cutsLeft && !cutsRight) out.push({ quote, start: i, end });
  }
  return out;
}

/** `occurrence` is 1-based. The model never supplies offsets; they are computed here. */
export function resolveSpan(source: string, quote: string, occurrence = 1): { span: Span; all: Span[] } | null {
  const all = occurrences(source, quote);
  if (!all.length) return null;
  return { span: all[occurrence - 1] ?? all[0], all };
}

export function isValidSpan(source: string, s: Span): boolean {
  return s.start >= 0 && s.end > s.start && s.end <= source.length && source.slice(s.start, s.end) === s.quote;
}

/** Role of the single date inside a span, preferring the quote then nearby source wording. */
export function dateRoleForSpan(source: string, span: Span): DateRole {
  if (dateMentionsIn(span.quote).length !== 1) return "unknown";
  const inQuote = dateRoleIn(span.quote);
  if (inQuote !== "unknown") return inQuote;
  // Quote may be just the date ("Jan 10"): inspect the source clause around its exact offsets.
  if (isValidSpan(source, span)) return dateRoleNear(source, span.start, span.end);
  return dateRoleNear(source, 0, 0);
}

/**
 * Two separate findings describe one date range (start + end) rather than a conflict.
 * Example: "mulai 10 Jan ... selesai 20 Feb" or "start Jan 10, finish Feb 20".
 */
export function isDateRangePair(source: string, a: Span, b: Span): boolean {
  if (dateMentionsIn(a.quote).length !== 1 || dateMentionsIn(b.quote).length !== 1) return false;
  const roleA = dateRoleForSpan(source, a);
  const roleB = dateRoleForSpan(source, b);
  return (roleA === "start" && roleB === "end") || (roleA === "end" && roleB === "start");
}
