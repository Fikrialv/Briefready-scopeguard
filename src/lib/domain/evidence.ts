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
