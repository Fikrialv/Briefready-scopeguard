export type Label = "confirmed" | "unclear" | "missing";

export function macroF1(pairs: [Label, Label][]) {
  const per = (["confirmed", "unclear", "missing"] as Label[]).map((label) => {
    const tp = pairs.filter(([e, g]) => e === label && g === label).length;
    const fp = pairs.filter(([e, g]) => e !== label && g === label).length;
    const fn = pairs.filter(([e, g]) => e === label && g !== label).length;
    return { label, tp, fp, fn, f1: tp ? (2 * tp) / (2 * tp + fp + fn) : 0 };
  });
  return { per, macro: per.reduce((n, p) => n + p.f1, 0) / per.length };
}
