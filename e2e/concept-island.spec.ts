import { expect, test } from "@playwright/test";

test.describe("the 3D island concept", () => {
  // Without a graphics card the 3D takes most of the time, and a slow machine needs more of it.
  test.describe.configure({ timeout: 60_000 });

  test("opens at its own address, stays out of search, and sends nothing", async ({ page }) => {
    const errors: string[] = [];
    const sent: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (request.method() !== "GET") sent.push(`${request.method()} ${request.url()}`);
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/concepts/island");

    await expect(page.getByRole("heading", { level: 1, name: "Build your perfect date." })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    await expect(page.getByText("This is a concept. Nothing is saved.")).toBeVisible();

    await page.getByRole("button", { name: "I'd love that" }).click();
    await page.getByRole("button", { name: "Laughed all night" }).click();
    const missing = page.getByLabel("What's missing from the island?");
    await missing.fill("Roller skating");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("“Roller skating” would look good on an island.")).toBeVisible();
    await expect(missing).toHaveValue("");
    await page.getByRole("button", { name: "I'd buy this one" }).click();
    await expect(page.getByRole("button", { name: "Good pick!" })).toHaveAttribute("aria-pressed", "true");

    expect(sent).toEqual([]);
    expect(errors).toEqual([]);
  });
});
