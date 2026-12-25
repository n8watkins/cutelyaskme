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

    await expect(page).toHaveTitle("Cutely Ask Me: build your perfect date");
    await expect(page.getByRole("heading", { level: 1, name: "Build your perfect date." })).toBeVisible();
    for (const heading of [
      "Every pick says something.",
      "What made your best date so good?",
      "Now ask them.",
      "Here's your night.",
      "Keep the proof.",
      "Then hold on to it.",
      "So, who are you taking?",
    ]) {
      await expect(page.getByRole("heading", { level: 2, name: heading, exact: true })).toHaveCount(1);
    }

    await expect(page.getByRole("link", { name: "Join the waitlist" })).toHaveAttribute(
      "href",
      "https://n8builds.dev/upcoming?interest=cutelyaskme#cutelyaskme",
    );
    await expect(page.getByRole("link", { name: "Try the demo" })).toHaveAttribute("href", "/invite/Your-Name");
    await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/dashboard");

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
    await expect(footer).toContainText("We only email you about launch.");

    // Every scene on the way down, including the ones the 3D loads for.
    for (const id of ["reflect", "ask", "night", "booth", "gift", "close"]) {
      await page.locator(`#${id}`).evaluate((node) => node.scrollIntoView());
      await page.waitForTimeout(250);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    // The very bottom still offers the way in, not an empty sky.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(footer).toBeInViewport();
    await expect(page.getByRole("link", { name: "Join the waitlist" })).toBeInViewport();
    await expect(page.locator("#close [data-panel]")).toHaveCSS("opacity", "1");
    expect(errors).toEqual([]);
  });

  test("landing page remembers what a visitor would love, without their name", async ({ page }) => {
    const saved: { id: string; body: Record<string, unknown> }[] = [];
    page.on("response", (response) => {
      if (new URL(response.url()).pathname !== "/api/wishes" || response.status() !== 204) return;
      const body = response.request().postDataJSON() as Record<string, unknown>;
      saved.push({ id: String(body.id), body });
    });
    await page.goto("/");

    const deck = page.getByRole("group", { name: /^Date ideas/ });
    const love = page.getByRole("button", { name: "I'd love that" });
    await expect(deck).toContainText("Tacos from a truck");
    await love.click();
    await expect(deck).toContainText("Stars from a hilltop");
    // A change of heart puts the card back.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(deck).toContainText("Tacos from a truck");
    await love.click();
    await deck.press("ArrowLeft");
    await deck.press("ArrowRight");
    for (let left = 5; left > 0; left -= 1) await page.getByRole("button", { name: "Not for me" }).click();
    await expect(page.getByText("2 places you'd love.")).toBeVisible();

    await page.getByRole("button", { name: "What does it say about me?" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "You want the night to be loud." })).toBeInViewport();

    await page.getByRole("button", { name: "Laughed all night" }).click();
    await expect(page.getByText("Then start with something you're both bad at.")).toBeVisible();
    // It only says thank you once the words are safe, and keeps them if not.
    const missing = page.getByLabel("What's missing from the island?");
    await page.route("**/api/wishes", (route) => route.fulfill({ status: 503 }));
    await missing.fill("Roller skating");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("That didn't go through. Press Send to try again.")).toBeVisible();
    await expect(missing).toHaveValue("Roller skating");
    await page.unroute("**/api/wishes");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("“Roller skating” is on our list.")).toBeVisible();
    await expect(missing).toHaveValue("");

    // The name is for the page only.
    await page.getByLabel("Who are you asking?").fill("Sam");
    await page.getByRole("button", { name: "Heart", exact: true }).click();
    await page.getByRole("button", { name: "I'd buy this one" }).click();
    await expect(page.getByRole("button", { name: "Noted. Thank you!" })).toBeVisible();

    await expect.poll(() => saved.at(-1)?.body.gift, { timeout: 15_000 }).toBe("locket");
    expect(JSON.stringify(saved)).not.toContain("Sam");
    if (process.env.TURSO_DATABASE_URL) {
      const client = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
      const { rows } = await client.execute({ sql: "SELECT * FROM date_wishes WHERE id = ?", args: [saved.at(-1)!.id] });
      client.close();
      expect(rows).toHaveLength(1);
      expect(JSON.parse(String(rows[0].loved))).toEqual(["tacos", "books"]);
      expect(rows[0]).toMatchObject({ best_part: "laughed", gift: "locket", note: "Roller skating" });
    }
  });

  test("landing booth prints a picture that can be saved", async ({ page, isMobile }) => {
    // A phone browser that can't share a picture, as inside many social apps.
    await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
    await page.goto("/");
    await page.locator("#booth").evaluate((node) => node.scrollIntoView());
    const strip = page.getByRole("img", { name: /^Four photo booth frames/ });
    await expect(strip).toBeVisible();
    const save = page.getByRole("button", { name: "Save print" });
    await expect(save).toBeEnabled({ timeout: 20_000 });
    // Their own photo, plain red here, takes the first frame. The field empties so it can be chosen again.
    const photo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR42mO8IyfHAANMDEgANwcAOHIBID2Vy4IAAAAASUVORK5CYII=", "base64");
    const photos = page.getByLabel("Use my photos");
    await photos.setInputFiles({ name: "us.png", mimeType: "image/png", buffer: photo });
    await expect
      .poll(() =>
        strip.evaluate((node) => {
          const canvas = node as HTMLCanvasElement;
          const [red, green, blue] = canvas.getContext("2d")!.getImageData(canvas.width * 0.25, canvas.height * 0.2, 1, 1).data;
          return red - Math.max(green, blue);
        }),
      )
      .toBeGreaterThan(90);
    await expect(photos).toHaveValue("");
    await page.getByRole("button", { name: "Booth, 1964" }).click();
    if (isMobile) {
      await save.click();
      const kept = page.getByRole("dialog", { name: "Your picture" });
      await expect(kept.getByRole("img", { name: "Your picture" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(kept).toHaveCount(0);
    } else {
      const download = page.waitForEvent("download");
      await save.click();
      expect((await download).suggestedFilename()).toBe("our-night.png");
    }
  });

  test("landing page runs the real ask, then points on to the demo", async ({ page }) => {
    await page.goto("/");

    const ask = page.getByRole("figure", { name: "A preview of the ask" });
    await ask.scrollIntoViewIfNeeded();
    await ask.getByLabel("Who are you asking?").fill("Sam");
    await expect(ask.getByText("Sam, will you go on a date with me?")).toBeVisible();
    // Keyboard attempts dodge once each and the button answers back.
    await ask.getByRole("button", { name: "No", exact: true }).press("Enter");
    await expect(ask.getByText(/^“.+”$/)).toBeVisible();

    // With motion on, every dodge keeps the whole No button inside the card.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const decline = ask.getByRole("button", { name: "No", exact: true });
    for (let attempt = 0; attempt < 6; attempt += 1) {
      if (attempt > 0) await decline.press("Enter");
      await page.waitForTimeout(700);
      const [card, button] = await Promise.all([ask.boundingBox(), decline.boundingBox()]);
      expect(card).not.toBeNull();
      expect(button).not.toBeNull();
      expect(button!.x).toBeGreaterThanOrEqual(card!.x);
      expect(button!.y).toBeGreaterThanOrEqual(card!.y);
      expect(button!.x + button!.width).toBeLessThanOrEqual(card!.x + card!.width);
      expect(button!.y + button!.height).toBeLessThanOrEqual(card!.y + card!.height);
    }

    await ask.getByRole("button", { name: "Yes!" }).click();
    await expect(ask.getByRole("status")).toContainText("Sam said yes!");
    await ask.getByRole("link", { name: "See the full invite" }).click();
    await expect(page).toHaveURL(/\/invite\/Sam$/);
    await expect(page.getByRole("heading", { level: 1, name: "Sam..." })).toBeVisible();
  });

  test("unknown paths answer 404 with the app's not-found page", async ({ page }) => {
    const response = await page.goto("/zz-no-such-page");
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: "This page got lost in the mail." }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Go home" })).toHaveAttribute("href", "/");
    await expect(page.getByRole("link", { name: "Plan a date" })).toHaveAttribute("href", "/send");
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
        "Playwright",
        "recipient@example.test",
        "Los Angeles, CA",
      ],
    });

    try {
      await page.goto(`/invite/${token}`);
      expect(
        await page.evaluate(() =>
          window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        ),
      ).toBe(true);
      await page.getByRole("button", { name: "Yes!" }).click();
      await expect(page.getByRole("heading", { name: "What day feels sweet?" })).toBeVisible();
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
