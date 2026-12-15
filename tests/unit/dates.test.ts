import { describe, expect, it } from "vitest";
import { dateRoleIn, datesIn } from "@/lib/domain/text";
import { ext, req } from "../fake/scenarios";
import { run } from "./helpers";

describe("date ranges are not deadline conflicts", () => {
  it.each([
    ["Start Jan 10, finish Feb 20.", "Jan 10", "Feb 20"],
    ["Proyek mulai 10 Jan dan selesai 20 Feb.", "10 Jan", "20 Feb"],
    ["Kickoff mulai 10 Jan, selesai 20 Feb.", "10 Jan", "20 Feb"],
  ])("keeps separate start and end dates confirmed: %s", (text, startQuote, endQuote) => {
    const r = run(text, ext([
      req("deadline", `Start: ${startQuote}`, startQuote),
      req("deadline", `End: ${endQuote}`, endQuote),
    ]));
    expect(r.analysis.findings.map((f) => f.status)).toEqual(["confirmed", "confirmed"]);
    expect(r.analysis.findings.every((f) => !f.flags.includes("conflict"))).toBe(true);
    expect(r.field("deadline").conflict).toBe(false);
    expect(r.field("deadline").status).toBe("confirmed");
  });

  it("still flags genuinely contradictory end dates", () => {
    const text = "Finish Jan 10. Finish Feb 20.";
    const r = run(text, ext([
      req("deadline", "Finish Jan 10", "Jan 10"),
      req("deadline", "Finish Feb 20", "Feb 20"),
    ]));
    expect(r.analysis.findings.map((f) => f.status)).toEqual(["unclear", "unclear"]);
    expect(r.analysis.findings.every((f) => f.flags.includes("conflict"))).toBe(true);
  });

  it("classifies date marker roles and extracts normalised dates", () => {
    expect(dateRoleIn("mulai 10 Jan")).toBe("start");
    expect(dateRoleIn("selesai 20 Feb")).toBe("end");
    expect(dateRoleIn("10 Jan")).toBe("unknown");
    expect(datesIn("Start Jan 10, finish Feb 20.")).toEqual(["1-10", "2-20"]);
  });
});
