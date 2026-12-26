import { expect, test } from "@playwright/test";
import { createClient } from "@libsql/client";

test.describe("public experience", () => {
  // Fixed device timezone so the detected-timezone default is deterministic.
  test.use({ timezoneId: "America/Los_Angeles" });

  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("landing page tells the story and links its calls to action", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });

    await page.goto("/");

    await expect(page).toHaveTitle("Cutely Ask Me: ask cutely, meet in the middle");
    for (const tag of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
      await expect(page.locator(tag)).toHaveAttribute("content", /\/art\/share\/site\.png$/);
    }
    await expect(page.getByRole("heading", { level: 1, name: "Ask cutely. Meet in the middle." })).toBeVisible();
    // The card to play with shows before anyone has to scroll.
    await expect(page.getByLabel(/^To/)).toBeInViewport();
    for (const part of ["Sam gets a link", "Sam taps what sounds fun", "You get a date in the middle"]) {
      await expect(page.getByRole("heading", { level: 2, name: part })).toBeVisible();
    }

    const waitlist = page.getByRole("link", { name: "Join the waitlist" });
    await expect(waitlist).toHaveCount(2);
    for (const link of await waitlist.all()) {
      await expect(link).toHaveAttribute(
        "href",
        "https://n8builds.dev/upcoming?interest=cutelyaskme#cutelyaskme",
      );
    }
    const demo = page.getByRole("link", { name: "Try the demo" });
    await expect(demo).toHaveCount(2);
    for (const link of await demo.all()) await expect(link).toHaveAttribute("href", "/demo");
    await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/dashboard");
    await expect(page.getByText("We only email you about launch.")).toBeVisible();

    const footer = page.getByRole("contentinfo");
    await expect(footer).toContainText("A small project by n8builds.dev");
    await expect(footer.getByRole("link", { name: "n8builds.dev" })).toHaveAttribute(
      "href",
      "https://n8builds.dev",
    );
    await expect(footer.getByRole("link", { name: "Portfolio" })).toHaveAttribute(
      "href",
      "https://portfolio.n8builds.dev",
    );

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    expect(errors).toEqual([]);
  });

  test("landing page passes one ask along, then hands it to the demo", async ({ page }) => {
    await page.goto("/");
    const look = page.getByRole("radio", { name: "Beach" });
    await look.check({ force: true });
    await expect(page.locator("[data-look]").first()).toHaveAttribute("data-look", "beach");
    await page.getByLabel(/^To/).fill("Robin");
    await page.getByLabel(/^From/).fill("Kai");
    await expect(page.getByRole("heading", { name: "Robin gets a link" })).toBeVisible();

    // With motion on, No stays inside its box and off Yes, however often they try.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const reply = page.getByRole("group", { name: "What they see" });
    const yes = reply.getByRole("button", { name: "Yes!" });
    const no = reply.getByRole("button").filter({ hasNotText: "Yes!" });
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await no.press("Enter");
      await page.waitForTimeout(400);
      const [box, yesBox, noBox] = await Promise.all([reply.boundingBox(), yes.boundingBox(), no.boundingBox()]);
      expect(noBox!.x).toBeGreaterThanOrEqual(box!.x - 1);
      expect(noBox!.x + noBox!.width).toBeLessThanOrEqual(box!.x + box!.width + 1);
      expect(noBox!.y + noBox!.height).toBeLessThanOrEqual(box!.y + box!.height + 1);
      const apart =
        noBox!.x + noBox!.width <= yesBox!.x ||
        yesBox!.x + yesBox!.width <= noBox!.x ||
        noBox!.y + noBox!.height <= yesBox!.y ||
        yesBox!.y + yesBox!.height <= noBox!.y;
      expect(apart).toBe(true);
    }
    await yes.click();
    await expect(reply.getByRole("status")).toHaveText("Robin said yes!");

    // What they peel off is what the date is made of, food first.
    for (const idea of ["Karaoke", "Ramen"]) await page.getByRole("button", { name: idea, exact: true }).click();
    await expect(page.getByText("2 of 5")).toBeVisible();
    await expect(page.getByRole("list").filter({ hasText: "6:30 PM" }).getByRole("listitem")).toHaveText([
      /6:30 PM\s*Ramen/,
      /7:40 PM\s*Karaoke/,
    ]);

    await page.getByRole("link", { name: "Try the demo" }).last().click();
    await expect(page).toHaveURL(/\/demo$/);
    const phone = page.getByRole("region", { name: "Your phone" });
    await expect(phone.getByLabel(/^To/)).toHaveValue("Robin");
    await expect(phone.getByLabel(/^From/)).toHaveValue("Kai");
    await expect(phone.getByRole("radio", { name: "Beach" })).toBeChecked();
  });

  test("the demo goes on with the same card, and starts over with a new one", async ({ page, isMobile }) => {
    test.skip(isMobile, "Only a computer has room for the link back to the home page.");
    const phone = page.getByRole("region", { name: "Your phone" });
    const play = async (to: string) => {
      await page.getByLabel(/^To/).fill(to);
      await page.getByRole("link", { name: "Try the demo" }).last().click();
      await expect(page).toHaveURL(/\/demo$/);
    };
    const goHome = async () => {
      await page.getByRole("link", { name: "Cutely Ask Me" }).first().click();
      await expect(page).toHaveURL(/\/$/);
    };

    await page.goto("/");
    await play("Robin");
    await phone.getByRole("button", { name: "Next, when you're free" }).click();
    await expect(phone.getByRole("heading", { name: "When are you free?" })).toBeVisible();

    await goHome();
    await play("Robin");
    await expect(phone.getByRole("heading", { name: "When are you free?" })).toBeVisible();

    await goHome();
    await play("Kim");
    await expect(phone.getByLabel(/^To/)).toHaveValue("Kim");
  });

  test("unknown paths answer 404 with the app's not-found page", async ({ page }) => {
    const response = await page.goto("/zz-no-such-page");
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: "This page got lost in the mail." }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Go home" })).toHaveAttribute("href", "/");
    await expect(page.getByRole("link", { name: "Ask someone out" })).toHaveAttribute("href", "/ask");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });

  test("name-based invite starts the recipient journey", async ({ page }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(message.text());
      }
    });

    await page.goto("/invite/Playwright");

    await expect(page).toHaveTitle(/Playwright, you're invited on a date/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Playwright..." }),
    ).toBeVisible();
    await expect(
      page.getByText("Will you go on a date with me?"),
    ).toBeVisible();
    // Only a link with a token saves anything, so this one says so all the way through.
    const sample = page.getByText("This is a sample. Nothing you pick is saved.");
    await expect(sample).toBeVisible();

    const accept = page.getByRole("button", { name: "Yes!" });
    const decline = page.getByRole("button", { name: "No", exact: true });
    await expect(accept).toBeEnabled();
    // Buttons keep their Tailwind type scale: no global rule may override
    // the "text-2xl font-black" on the main call to action.
    expect(
      await accept.evaluate((button) => {
        const style = getComputedStyle(button);
        return { size: style.fontSize, weight: style.fontWeight };
      }),
    ).toEqual({ size: "24px", weight: "900" });
    const [acceptBounds, declineBounds] = await Promise.all([
      accept.boundingBox(),
      decline.boundingBox(),
    ]);
    expect(acceptBounds).not.toBeNull();
    expect(declineBounds).not.toBeNull();
    expect(
      acceptBounds!.x + acceptBounds!.width <= declineBounds!.x ||
        declineBounds!.x + declineBounds!.width <= acceptBounds!.x ||
        acceptBounds!.y + acceptBounds!.height <= declineBounds!.y ||
        declineBounds!.y + declineBounds!.height <= acceptBounds!.y,
    ).toBe(true);
    expect(
      await accept.evaluate((button) => {
        const bounds = button.getBoundingClientRect();
        return document.elementFromPoint(
          bounds.left + bounds.width / 2,
          bounds.top + bounds.height / 2,
        ) === button;
      }),
    ).toBe(true);
    await accept.click();

    await expect(
      page.getByRole("heading", { level: 1, name: "What day feels sweet?" }),
    ).toBeVisible();
    await expect(sample).toBeVisible();
    expect(pageErrors).toEqual([]);
    expect(
      consoleErrors.filter((message) => /hydration|React error #418/i.test(message)),
    ).toEqual([]);
  });

  test("anonymous invite completes with the detected event timezone", async ({ page, baseURL }) => {
    const token = crypto.randomUUID();
    const inviteId = crypto.randomUUID();
    const client = createClient({
      url: process.env.TURSO_DATABASE_URL!,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
    // The local SQLite file is shared with the app server; a remote libSQL
    // database (PLAYWRIGHT_BASE_URL runs) handles its own locking.
    if (process.env.TURSO_DATABASE_URL!.startsWith("file:")) {
      await client.execute("PRAGMA busy_timeout = 5000");
    }
    await client.execute({
      sql: `
        INSERT INTO invites (
          id, token, sender_id, recipient_name, recipient_email, location, status
        ) VALUES (?, ?, ?, ?, ?, ?, 'pending')
      `,
      args: [
        inviteId,
        token,
        "sender-playwright",
        "Anne-Marie 100%",
        "recipient@example.test",
        "Los Angeles, CA",
      ],
    });

    try {
      await page.goto(`/invite/${token}`);
      // Their name, the way the sender typed it.
      await expect(page.getByRole("heading", { level: 1, name: "Anne-Marie 100%...", exact: true })).toBeVisible();
      expect(
        await page.evaluate(() =>
          window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        ),
      ).toBe(true);
      await page.getByRole("button", { name: "Yes!" }).click();
      await expect(page.getByRole("heading", { name: "What day feels sweet?" })).toBeVisible();
      await expect(page.getByText("This is a sample.")).toHaveCount(0);
      expect(
        await page.evaluate(() =>
          window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        ),
      ).toBe(true);
      await expect(page.locator("main section")).toHaveCount(1);
      await expect(page.locator("canvas")).toHaveCount(0);
      // The first suggestion is "Today is actually open" on Fri-Sun and its evening slots
      // disappear as the day goes on; the second is always a later weekend day.
      await page.getByRole("button", { name: /Weekend energy/ }).click();
      await page.getByRole("button", { name: "continue" }).click();
      await expect(page.getByRole("button", { name: /6:30 PM/ })).toBeVisible();
      await expect(page.locator("main section")).toHaveCount(1);
      await page.getByRole("button", { name: /6:30 PM/ }).click();
      await page.getByRole("button", { name: "continue" }).click();
      await expect(page.getByRole("button", { name: /Bookstore/ })).toBeVisible();
      await expect(page.locator("main section")).toHaveCount(1);
      await page.getByRole("button", { name: /Bookstore/ }).click();
      await page.getByRole("button", { name: /Photo booth/ }).click();
      await page.getByRole("button", { name: /Bookstore.*Photo booth.*→/ }).click();
      await page.getByRole("button", { name: /Pizza/ }).click();
      await page.getByRole("button", { name: "add the fun" }).click();
      await page.getByRole("button", { name: /Keep it casual/ }).click();
      await page.getByRole("button", { name: "Almost there →" }).click();

      // The date's timezone defaults to the device zone (this context runs
      // in Los Angeles); the search is only an override.
      const lockIn = page.getByRole("button", { name: "Lock it in 🔒" });
      await expect(page.getByTestId("timezone-value")).toContainText(
        "Los Angeles - Pacific",
      );
      await expect(lockIn).toBeEnabled();
      await page.getByRole("button", { name: "Change the date timezone" }).click();
      await page.getByRole("combobox", { name: "Date timezone" }).fill("new yo");
      await page.getByRole("option", { name: /New York - Eastern/ }).click();
      await expect(page.getByTestId("timezone-value")).toContainText("New York - Eastern");
      await page.getByRole("button", { name: "Change the date timezone" }).click();
      await page.getByRole("combobox", { name: "Date timezone" }).fill("los angeles");
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("timezone-value")).toContainText("Los Angeles - Pacific");
      const createResponsePromise = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/plans") &&
          response.request().method() === "POST",
      );
      await lockIn.click();
      const createResponse = await createResponsePromise;
      expect(createResponse.ok()).toBe(true);

      await expect(
        page.getByRole("heading", { level: 1, name: "It's a date! 🎉" }),
      ).toBeVisible({ timeout: 10_000 });
      const plan = await client.execute({
        sql: `
          SELECT date_plans.id, date_plans.timezone, invites.status
          FROM date_plans
          INNER JOIN invites ON invites.id = date_plans.invite_id
          WHERE invites.id = ?
        `,
        args: [inviteId],
      });
      expect(plan.rows[0]).toEqual(
        expect.objectContaining({
          timezone: "America/Los_Angeles",
          status: "completed",
        }),
      );
      const planId = String(plan.rows[0]?.id);
      const capabilityCookieName = `plan_capability_${planId}`;
      const setCookie = (await createResponse.allHeaders())["set-cookie"] ?? "";
      expect(setCookie).toContain(`${capabilityCookieName}=`);
      if (!(await page.context().cookies()).some((cookie) => cookie.name === capabilityCookieName)) {
        const cookiePair = setCookie.split(";", 1)[0];
        const separator = cookiePair.indexOf("=");
        await page.context().addCookies([{
          name: cookiePair.slice(0, separator),
          value: cookiePair.slice(separator + 1),
          url: baseURL!,
        }]);
      }

      const duplicate = await page.request.post("/api/plans", {
        data: { inviteToken: token, timezone: "America/Los_Angeles" },
      });
      expect(duplicate.status()).toBe(409);
      await page.getByRole("link", { name: "See the plan ✨" }).click();
      await expect(page).toHaveURL(`/plan/${planId}`);
    } finally {
      client.close();
    }
  });

  test("responses carry the browser security baseline", async ({ request }) => {
    const response = await request.get("/");
    const contentSecurityPolicy = response.headers()["content-security-policy"];
    expect(contentSecurityPolicy).toContain("frame-ancestors 'none'");
    expect(contentSecurityPolicy).toContain("'strict-dynamic'");
    expect(contentSecurityPolicy).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
    expect(contentSecurityPolicy).not.toContain("'unsafe-inline'");
    expect(contentSecurityPolicy).not.toContain("'unsafe-eval'");
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response.headers()["strict-transport-security"]).toContain("max-age=63072000");
  });
});

test.describe("invite celebration", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });

  test("uses confetti only on desktop when motion is allowed", async ({ page }) => {
    await page.goto("/invite/Playwright");

    const accept = page.getByRole("button", { name: "Yes!" });
    const decline = page.getByRole("button", { name: "No", exact: true });
    // The card springs in and the No button springs between spots, so the
    // controls are compared once they settle rather than mid-animation.
    const expectSeparatedControls = () =>
      expect(async () => {
        const [acceptBounds, declineBounds] = await Promise.all([
          accept.boundingBox(),
          decline.boundingBox(),
        ]);
        expect(acceptBounds).not.toBeNull();
        expect(declineBounds).not.toBeNull();
        expect(
          acceptBounds!.x + acceptBounds!.width <= declineBounds!.x ||
            declineBounds!.x + declineBounds!.width <= acceptBounds!.x ||
            acceptBounds!.y + acceptBounds!.height <= declineBounds!.y ||
            declineBounds!.y + declineBounds!.height <= acceptBounds!.y,
        ).toBe(true);
      }).toPass({ timeout: 3_000 });

    await expectSeparatedControls();
    await decline.dispatchEvent("pointerdown", { pointerType: "touch" });
    await expectSeparatedControls();
    await accept.click();

    await expect(
      page.getByRole("heading", { level: 1, name: "What day feels sweet?" }),
    ).toBeVisible();

    const hasDesktopViewport = await page.evaluate(() =>
      window.matchMedia("(min-width: 640px)").matches,
    );
    await expect(page.locator("canvas")).toHaveCount(hasDesktopViewport ? 1 : 0);
  });
});
