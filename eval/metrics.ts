export type Label = "confirmed" | "unclear" | "missing";

export const LABELS: Label[] = ["confirmed", "unclear", "missing"];

export interface PerLabelMetric {
  label: Label;
  tp: number;
  fp: number;
  fn: number;
  support: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface FieldMetrics {
  /** Number of evaluated (expected, predicted) field pairs. */
  total: number;
  accuracy: number;
  /** Macro-averaged precision across the three labels. */
  precision: number;
  /** Macro-averaged recall across the three labels. */
  recall: number;
  /** Macro-averaged F1 across the three labels (field-level macro-F1). */
  macroF1: number;
  perLabel: PerLabelMetric[];
}

export function fieldMetrics(pairs: [Label, Label][]): FieldMetrics {
  const perLabel: PerLabelMetric[] = LABELS.map((label) => {
    const tp = pairs.filter(([e, g]) => e === label && g === label).length;
    const fp = pairs.filter(([e, g]) => e !== label && g === label).length;
    const fn = pairs.filter(([e, g]) => e === label && g !== label).length;
    const support = tp + fn;
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    const f1 = tp ? (2 * tp) / (2 * tp + fp + fn) : 0;
    return { label, tp, fp, fn, support, precision, recall, f1 };
  });
  const total = pairs.length;
  const correct = pairs.filter(([e, g]) => e === g).length;
  const precision = perLabel.reduce((n, p) => n + p.precision, 0) / LABELS.length;
  const recall = perLabel.reduce((n, p) => n + p.recall, 0) / LABELS.length;
  const macroF1 = perLabel.reduce((n, p) => n + p.f1, 0) / LABELS.length;
  return {
    total,
    accuracy: total ? correct / total : 0,
    precision,
    recall,
    macroF1,
    perLabel,
  };
}

/** Backward-compatible compact shape used by the dataset test. */
export function macroF1(pairs: [Label, Label][]) {
  const m = fieldMetrics(pairs);
  return {
    per: m.perLabel.map(({ label, tp, fp, fn, f1 }) => ({ label, tp, fp, fn, f1 })),
    macro: m.macroF1,
  };
}
