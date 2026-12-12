import { DEPENDENCIES } from "./catalog";
import { UNRESOLVED, type FieldState } from "./state";

export const RANKING_VERSION = "ranking-1.0";

export interface RankedDecision {
  state: FieldState;
  priority: number;
  critical: 0 | 1;
  impact: number;
  reach: number;
  downstream: string[];
}

export class GraphError extends Error {}

export function validateGraph(nodes: Set<string>, edges: [string, string][]): Map<string, string[]> {
  const adj = new Map<string, string[]>([...nodes].map((n) => [n, []]));
  for (const [a, b] of edges) {
    if (!nodes.has(a) || !nodes.has(b)) throw new GraphError(`Unknown decision in edge ${a} -> ${b}`);
    adj.get(a)!.push(b);
  }
  const mark = new Map<string, 1 | 2>();
  const visit = (n: string) => {
    if (mark.get(n) === 2) return;
    if (mark.get(n) === 1) throw new GraphError(`Dependency cycle at ${n}`);
    mark.set(n, 1);
    adj.get(n)!.forEach(visit);
    mark.set(n, 2);
  };
  nodes.forEach(visit);
  return adj;
}

/** Priority = 3 × critical + impact + min(3, reach); ties broken by field id. */
export function rankDecisions(states: FieldState[], edges: [string, string][] = DEPENDENCIES): RankedDecision[] {
  const ids = new Set(states.map((s) => s.def.id));
  // Catalog edges span all profiles; keep edges inside this one. Unknown ids anywhere else are errors.
  const known = new Set(edges === DEPENDENCIES ? DEPENDENCIES.flat() : []);
  const adj = validateGraph(ids, edges.filter(([a, b]) => !((known.has(a) && !ids.has(a)) || (known.has(b) && !ids.has(b)))));
  const open = new Set(states.filter((s) => UNRESOLVED.includes(s.status)).map((s) => s.def.id));

  return states
    .filter((s) => open.has(s.def.id))
    .map((state) => {
      const seen = new Set<string>();
      const stack = [...adj.get(state.def.id)!];
      while (stack.length) {
        const n = stack.pop()!;
        if (!seen.has(n)) { seen.add(n); stack.push(...adj.get(n)!); }
      }
      const downstream = [...seen].filter((n) => open.has(n)).sort();
      const critical = state.critical || state.conflict ? 1 : 0;
      const impact = state.def.impact.reduce((a, b) => a + b, 0);
      const reach = Math.min(3, downstream.length);
      return { state, critical: critical as 0 | 1, impact, reach, downstream, priority: 3 * critical + impact + reach };
    })
    .sort((a, b) => b.priority - a.priority || a.state.def.id.localeCompare(b.state.def.id));
}
