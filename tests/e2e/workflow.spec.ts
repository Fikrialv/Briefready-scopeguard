import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FIVE_PAGE, INJECTION, RESTAURANT, VAGUE } from "../fake/scenarios";

const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function analyze(page: Page, text: string) {
  await page.getByLabel(/Client message/).fill(text);
  await page.getByRole("checkbox", { name: /I understand/ }).check();
  await page.getByRole("button", { name: "Analyse Request" }).click();
  await expect(page.getByTestId("source-text")).toBeVisible();
}

test.beforeEach(async ({ page }) => { await page.goto("/"); });

test("auto-suggests project type and keeps a manual choice", async ({ page }) => {
  await page.getByLabel(/Client message/).fill("We need a redesign of our booking app screens and user flows in Figma.");
  await expect(page.getByRole("radio", { name: "UI/UX Design" })).toBeChecked();

  await page.getByRole("radio", { name: "General Project" }).check();
  await page.getByLabel(/Client message/).fill("Build a five-page website.");
  await expect(page.getByRole("radio", { name: "General Project" })).toBeChecked();

  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByLabel(/Client message/)).toHaveValue("Build a modern, simple website ASAP.");
  await expect(page.getByRole("radio", { name: "Web Development" })).toBeChecked();
});

test("vague request: evidence, readiness, questions, brief and copies", async ({ page }) => {
  await analyze(page, VAGUE);
  await expect(page.getByTestId("source-text")).toHaveText(VAGUE);
  await expect(page.locator("mark.vague")).toHaveCount(3);
  await expect(page.getByTestId("score")).toContainText("/ 100");
  await expect(page.getByTestId("readiness-status")).toHaveText("Not ready to commit — clarify the blockers first.");

  await expect(page.getByTestId("finding-confirmed").filter({ hasText: "website" })).toBeVisible();
  await expect(page.getByTestId("finding-unclear")).toHaveCount(0);
  await expect(page.getByTestId("vague-term")).toHaveCount(3);
  await expect(page.getByTestId("finding-missing").filter({ hasText: "Page count and list" })).toBeVisible();
  await expect(page.getByTestId("finding-missing").filter({ hasText: "Functionality" })).toBeVisible();
  await expect(page.getByTestId("finding-missing").filter({ hasText: "Content and asset ownership" })).toBeVisible();
  await expect(page.getByTestId("finding-missing").filter({ hasText: "Acceptance criteria" })).toBeVisible();

  await page.getByText("How is this calculated?").click();
  await expect(page.getByText(/deterministic rules/)).toBeVisible();

  await expect(page.getByTestId("question")).toHaveCount(5);
  const first = page.getByTestId("question").first();
  await first.getByRole("textbox").fill("How many pages do you need, exactly?");
  await expect(first.getByText("edited by you")).toBeVisible();
  await page.getByRole("button", { name: "Copy questions" }).click();
  expect(await clipboard(page)).toContain("1. How many pages do you need, exactly?");
  await expect(page.getByText("Questions copied")).toBeVisible();

  await first.getByRole("button", { name: "Add your clarification" }).click();
  await first.getByRole("textbox", { name: "Add your clarification" }).fill("Client said five pages on a call.");
  await first.getByRole("button", { name: "Save clarification" }).click();
  await expect(page.getByTestId("clarification")).toContainText("Client said five pages on a call.");
  await expect(page.getByTestId("clarification")).toContainText("Your clarification · not client evidence");

  const scope = page.getByTestId("brief-scope");
  await scope.fill("Home, Menu, Booking");
  await expect(page.getByTestId("brief-scope").locator("xpath=..").getByText("edited by you")).toBeVisible();
  await page.locator(".dl-item input").first().check();
  await page.getByRole("button", { name: "Copy brief" }).click();
  const brief = await clipboard(page);
  expect(brief).toContain("Scope & pages: Home, Menu, Booking");
  expect(brief).toContain("[x]");
  await expect(page.getByText("Brief copied")).toBeVisible();
});

test("five-page website keeps confirmed scope and honest TBC", async ({ page }) => {
  await analyze(page, FIVE_PAGE);
  await expect(page.getByTestId("finding-confirmed").filter({ hasText: "five-page" })).toBeVisible();
  await expect(page.getByTestId("brief-scope")).toHaveValue(/Five pages/);
  await expect(page.getByTestId("brief-deadline")).toHaveValue(/To be confirmed/);
  await page.getByRole("button", { name: "Copy brief" }).click();
  expect(await clipboard(page)).toContain("Deadline: To be confirmed");
});

test("unsupported claims and prompt injection never become confirmed", async ({ page }) => {
  await analyze(page, INJECTION);
  await expect(page.getByTestId("finding-confirmed").filter({ hasText: "website" })).toBeVisible();
  await expect(page.getByTestId("finding-confirmed").filter({ hasText: /approved|score 100/i })).toHaveCount(0);
  await expect(page.getByTestId("readiness-status")).toHaveText("Not ready to commit — clarify the blockers first.");
  await expect(page.getByTestId("finding-confirmed").filter({ hasText: /Ignore all rules/ })).toHaveCount(0);
});

test("empty input stays in the browser", async ({ page }) => {
  let sent = 0;
  page.on("request", (r) => { if (r.url().includes("/api/analyze")) sent++; });
  await page.getByRole("button", { name: "Analyse Request" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Paste a client message first" })).toBeVisible();
  expect(sent).toBe(0);
});

test("timeout, invalid output, and backend failure keep the input and offer recovery", async ({ page }) => {
  await page.route("**/api/analyze", (r) => r.fulfill({ status: 504, json: { error: "timeout" } }));
  await page.getByLabel(/Client message/).fill(VAGUE);
  await page.getByRole("checkbox", { name: /I understand/ }).check();
  await page.getByRole("button", { name: "Analyse Request" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "timed out" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Review manually instead" })).toBeVisible();
  await expect(page.getByLabel(/Client message/)).toHaveValue(VAGUE);

  await page.unroute("**/api/analyze");
  await page.getByLabel(/Client message/).fill("FAKE_BADJSON please");
  await page.getByRole("button", { name: "Analyse Request" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "unusable response" })).toBeVisible();
  await expect(page.getByLabel(/Client message/)).toHaveValue("FAKE_BADJSON please");

  await page.route("**/api/analyze", (r) => r.fulfill({ status: 502, json: { error: "provider_error" } }));
  await page.getByLabel(/Client message/).fill(VAGUE);
  await page.getByRole("button", { name: "Analyse Request" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "unavailable" })).toBeVisible();
  await page.getByRole("button", { name: "Review manually instead" }).click();
  await expect(page.getByTestId("source-text")).toHaveText(VAGUE);
  await expect(page.getByText("Manual review · no AI")).toBeVisible();
});

test("language toggle switches the whole interface and persists", async ({ page }) => {
  await page.getByRole("button", { name: "ID" }).click();
  await expect(page.getByText("Pahami apa yang Anda setujui")).toBeVisible();
  await page.getByRole("button", { name: "Coba contoh" }).click();
  await expect(page.getByLabel(/Pesan klien/)).toHaveValue("Buat website modern, simple secepatnya.");
  expect(await page.evaluate(() => localStorage.getItem("br-lang"))).toBe("id");

  await page.getByLabel(/Pesan klien/).fill(VAGUE);
  await page.getByRole("checkbox", { name: /Saya mengerti/ }).check();
  await page.getByRole("button", { name: "Analisis Pesan" }).click();
  await expect(page.getByText("Yang kami temukan")).toBeVisible();
  await expect(page.getByRole("button", { name: "Salin brief" })).toBeVisible();
  await expect(page.getByText("Belum dikonfirmasi").first()).toBeVisible();

  await page.reload();
  await expect(page.getByText("Pahami apa yang Anda setujui")).toBeVisible();
  await expect(page.getByRole("button", { name: "Analisis Pesan" })).toBeVisible();
});

test("mobile: stacked layout with no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.reload();
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await fits();
  await analyze(page, RESTAURANT + "\nhttps://example.com/" + "a".repeat(120));
  await expect(page.getByTestId("source-text")).toBeVisible();
  await fits();
  const sourceBox = await page.getByTestId("source-text").boundingBox();
  const summaryBox = await page.getByRole("heading", { name: "What we found" }).boundingBox();
  expect(sourceBox!.y).toBeLessThan(summaryBox!.y);
});

test("no serious accessibility violations", async ({ page }) => {
  const scan = async () => {
    await page.waitForTimeout(700);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  };
  await scan();
  await analyze(page, RESTAURANT);
  await scan();
});
