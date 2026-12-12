import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { RESTAURANT, VAGUE } from "../fake/scenarios";

const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("button", { name }).click();
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const gate = (page: Page) => page.getByRole("checkbox", { name: /I have checked this/ });

async function analyze(page: Page, text: string) {
  await page.getByLabel("Client project request").fill(text);
  await page.getByRole("checkbox", { name: /I understand/ }).check();
  await page.getByRole("button", { name: "Analyze request" }).click();
}

test.beforeEach(async ({ page }) => { await page.goto("/"); });

test("paste → analyze → review → clarify → prepare → edit → copy", async ({ page }) => {
  await analyze(page, RESTAURANT);
  await expect(page.getByRole("heading", { name: /^Confirmed/ })).toBeVisible();
  await expect(page.getByTestId("source-text")).toHaveText(RESTAURANT);
  await expect(page.getByTestId("rejected")).toContainText("Customer login");

  await page.getByRole("button", { name: "Show in original: online reservations" }).click();
  await expect(page.locator('mark[data-active="true"]')).toHaveText("online reservations");

  await nav(page, "Clarification");
  await expect(page.getByTestId("question")).toHaveCount(5);
  await expect(page.getByRole("button", { name: "Copy all questions" })).toBeDisabled();
  await gate(page).check();
  const first = page.getByTestId("question").first();
  await first.getByRole("textbox").first().fill("Which pages do you need, exactly?");
  await page.getByRole("button", { name: "Copy all questions" }).click();
  expect(await clipboard(page)).toContain("1. Which pages do you need, exactly?");
  await first.getByRole("button", { name: "Copy", exact: true }).click();
  expect(await clipboard(page)).toBe("Which pages do you need, exactly?");

  await nav(page, "Project brief");
  const brief = page.getByTestId("brief");
  await expect(brief).toHaveValue(/Online reservations/);
  expect((await brief.inputValue()).split("Unresolved Decisions:")[0]).not.toMatch(/gallery|modern|login/i);
  await brief.fill((await brief.inputValue()) + "\nEDITED LINE");
  await gate(page).check();
  await page.getByRole("button", { name: "Copy full brief" }).click();
  expect(await clipboard(page)).toContain("EDITED LINE");

  // A clarification must not silently overwrite the edited brief.
  await nav(page, "Clarification");
  const q = page.getByTestId("question").first();
  await q.locator("summary").click();
  await q.getByLabel("Client's answer or your clarification").fill("Home, Menu, About, Booking, Contact");
  await q.getByRole("button", { name: "Record clarification" }).click();
  await expect(page.getByTestId("clarification")).toContainText("Home, Menu");
  await nav(page, "Project brief");
  await expect(page.getByText("The review changed after you edited this brief.")).toBeVisible();
  await expect(gate(page)).not.toBeChecked();
  await page.getByRole("button", { name: /Rebuild from review/ }).click();
  await expect(brief).toHaveValue(/Home, Menu, About, Booking, Contact \[Your clarification/);

  await nav(page, "Checklist");
  await page.getByLabel("Task name").last().fill("Set up staging site");
  await page.getByRole("button", { name: "Add item" }).click();
  const confirmed = page.getByTestId("checklist-0");
  await confirmed.getByRole("checkbox").first().check();
  await confirmed.getByRole("textbox", { name: /^Description/ }).first().fill("My own description");
  await gate(page).check();
  await page.getByRole("button", { name: "Copy checklist" }).click();
  const list = await clipboard(page);
  expect(list).toContain("[x] ");
  expect(list).toContain("My own description");
  expect(list).toContain("Set up staging site");
  expect(list).toContain("Not approved scope.");

  await expect(page.getByTestId("source-text")).toHaveText(RESTAURANT);
});

test("blocked readiness, risks and ranking are shown", async ({ page }) => {
  await analyze(page, VAGUE);
  await nav(page, "Scope intelligence");
  await expect(page.getByTestId("readiness-status")).toHaveText("Blocked");
  await expect(page.getByTestId("risk").first()).toContainText("RISK-01");
  await expect(page.getByTestId("ranked").first()).toContainText("Priority");
});

test("empty input is rejected in the browser", async ({ page }) => {
  let sent = 0;
  page.on("request", (r) => { if (r.url().includes("/api/analyze")) sent++; });
  await page.getByRole("button", { name: "Analyze request" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Paste a client request first." })).toBeVisible();
  expect(sent).toBe(0);
});

test("a failure keeps the input and the previous result", async ({ page }) => {
  await analyze(page, VAGUE);
  await expect(page.getByTestId("source-text")).toHaveText(VAGUE);
  await nav(page, "New analysis");
  await analyze(page, "FAKE_BADJSON please");
  await expect(page.getByRole("alert").filter({ hasText: "unusable response" })).toBeVisible();
  await expect(page.getByLabel("Client project request")).toHaveValue("FAKE_BADJSON please");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await nav(page, "Requirements review");
  await expect(page.getByTestId("source-text")).toHaveText(VAGUE);
  await expect(page.getByText("The text or profile in the form has changed")).toBeVisible();
});

test("a slow, cancelled response never replaces a newer one", async ({ page }) => {
  await analyze(page, "FAKE_SLOW old request");
  await page.getByRole("button", { name: "Cancel" }).click();
  await analyze(page, VAGUE);
  await expect(page.getByTestId("source-text")).toHaveText(VAGUE);
  await page.waitForTimeout(3_000);
  await expect(page.getByTestId("source-text")).toHaveText(VAGUE);
});

test("clipboard failure leaves the text selectable", async ({ page }) => {
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("denied")); });
  await analyze(page, VAGUE);
  await nav(page, "Project brief");
  await gate(page).check();
  await page.getByRole("button", { name: "Copy full brief" }).click();
  await expect(page.getByText("The clipboard is not available.")).toBeVisible();
  await expect(page.getByRole("alert").getByRole("textbox")).toHaveValue(/PROJECT BRIEF/);
});

test("manual review works without AI, using exact source selection", async ({ page }) => {
  await page.route("**/api/analyze", (r) => r.fulfill({ status: 502, json: { error: "provider_error" } }));
  await analyze(page, VAGUE);
  await page.getByRole("button", { name: "Review manually instead" }).click();
  await page.getByLabel(/Exact phrase/).fill("Online shop");
  await page.getByRole("button", { name: "Add as confirmed" }).click();
  await expect(page.getByText("That exact phrase is not in the original request.")).toBeVisible();
  await page.getByLabel(/Exact phrase/).fill("website");
  await page.getByLabel("Decision", { exact: true }).selectOption("deliverables");
  await page.getByRole("button", { name: "Add as confirmed" }).click();
  await expect(page.getByTestId("finding-confirmed")).toContainText("website");
});

test("Indonesian interface and brief, original untouched", async ({ page }) => {
  await page.getByLabel("Language").selectOption("id");
  await page.getByLabel("Permintaan proyek dari klien").fill(VAGUE);
  await page.getByRole("checkbox", { name: /Saya mengerti/ }).check();
  await page.getByRole("button", { name: "Analisis permintaan" }).click();
  await expect(page.getByTestId("source-text")).toHaveText(VAGUE);
  await nav(page, "Brief proyek");
  await expect(page.getByTestId("brief")).toHaveValue(/BRIEF PROYEK[\s\S]*Perlu dikonfirmasi/);
});

test("mobile: stacked layout with no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.reload();
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await fits();
  await analyze(page, RESTAURANT + "\nhttps://example.com/" + "a".repeat(120));
  for (const view of ["Requirements review", "Scope intelligence", "Clarification", "Project brief", "Checklist"]) {
    await page.getByRole("button", { name: "Menu" }).click();
    await nav(page, view);
    await fits();
  }
});

test("no serious accessibility violations", async ({ page }) => {
  const scan = async () => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  };
  await scan();
  await analyze(page, RESTAURANT);
  await expect(page.getByTestId("source-text")).toBeVisible();
  for (const view of ["Requirements review", "Scope intelligence", "Clarification", "Project brief", "Checklist"]) {
    await nav(page, view);
    await scan();
  }
});
