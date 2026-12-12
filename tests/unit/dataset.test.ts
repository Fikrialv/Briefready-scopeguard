import { describe, expect, it } from "vitest";
import data from "../../eval/cases.json";
import { macroF1 } from "../../eval/metrics";
import { fieldsFor } from "@/lib/domain/catalog";
import type { Profile } from "@/lib/domain/types";

describe("evaluation dataset", () => {
  it("has 40 well-formed synthetic cases with a held-out split", () => {
    expect(data.cases).toHaveLength(40);
    expect(new Set(data.cases.map((c) => c.id)).size).toBe(40);
    expect(data.cases.filter((c) => c.split === "heldout")).toHaveLength(16);
    for (const c of data.cases) {
      const ids = fieldsFor(c.profile as Profile).map((f) => f.id);
      for (const f of [...c.confirmed, ...c.unclear]) expect(ids, `${c.id} ${f}`).toContain(f);
      for (const v of c.vague) expect(c.text.toLowerCase(), c.id).toContain(v.toLowerCase());
    }
  });
  it("computes macro F1", () => {
    expect(macroF1([["confirmed", "confirmed"], ["unclear", "unclear"], ["missing", "missing"]]).macro).toBe(1);
  });
});
