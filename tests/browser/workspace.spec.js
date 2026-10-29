import { test, expect } from "@playwright/test";
import { inputs, plan } from "../fixtures.js";
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Email address").fill("test@example.com");
  await page.getByLabel("Password", { exact: true }).fill("test-password-long");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Campaign library" }),
  ).toBeVisible();
});
test("generate, review, save, search, reopen, export, delete, sign out", async ({
  page,
}, info) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page
    .getByRole("button", { name: "New campaign", exact: false })
    .first()
    .click();
  await page.getByLabel("What’s the campaign idea?").fill(inputs.idea);
  await page.getByLabel("Who do you want to reach?").fill(inputs.audience);
  await page.getByLabel("Budget and timeframe").fill(inputs.budget);
  await page.getByRole("button", { name: "Build campaign plan" }).click();
  await expect(
    page.getByRole("heading", { name: plan.title, exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Channels", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Cafe partners" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Measurement", exact: true }).click();
  await expect(
    page.getByRole("cell", { name: "Sales", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Review & notes" }).click();
  await page.getByLabel("Campaign name").fill("Reviewed cafe launch");
  await page
    .getByLabel("Review notes and decisions")
    .fill("Get approval from three cafe partners.");
  await page.getByLabel("Review stage").selectOption("ready");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByRole("heading", { name: "Reviewed cafe launch" }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: "Review & notes" }).click();
  await expect(page.getByLabel("Review notes and decisions")).toHaveValue(
    "Get approval from three cafe partners.",
  );
  await page
    .getByRole("link", { name: "Campaign library", exact: true })
    .click();
  await page.getByRole("searchbox").fill("Reviewed cafe");
  await expect(
    page.getByRole("link", { name: "Reviewed cafe launch" }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/library-${info.project.name}.png`,
    fullPage: true,
  });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.getByRole("link", { name: "Reviewed cafe launch" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  expect((await download).suggestedFilename()).toMatch(/campaign-.*json/);
  await page.getByRole("tab", { name: "Review & notes" }).click();
  await page
    .getByRole("button", { name: "Delete campaign", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete campaign" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Campaign library" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back." }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("provider failure preserves brief and hostile imported text never executes", async ({
  page,
}) => {
  await page.getByRole("link", { name: "New campaign", exact: false }).click();
  await page
    .getByLabel("What’s the campaign idea?")
    .fill("simulate failure for a campaign");
  await page.getByLabel("Who do you want to reach?").fill(inputs.audience);
  await page.getByRole("button", { name: "Build campaign plan" }).click();
  await expect(page.getByRole("alert")).toContainText("could not be generated");
  await expect(page.getByLabel("What’s the campaign idea?")).toHaveValue(
    "simulate failure for a campaign",
  );
  await page
    .getByRole("link", { name: "Campaign library", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Discard changes" })
    .click();
  await page.locator("#import-file").setInputFiles({
    name: "campaign.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        inputs,
        plan: { ...plan, title: '<img src=x onerror="window.pwned=true">' },
      }),
    ),
  });
  await expect(
    page.getByRole("heading", {
      name: '<img src=x onerror="window.pwned=true">',
      exact: true,
    }),
  ).toBeVisible();
  expect(await page.evaluate(() => window.pwned)).toBeUndefined();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize().width);

  await page.getByRole("tab", { name: "Review & notes" }).click();
  await page
    .getByRole("button", { name: "Delete campaign", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete campaign" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Campaign library" }),
  ).toBeVisible();
});
