import { expect, test, type Page, type Route } from "@playwright/test";
import { createClient } from "@libsql/client";

test.describe("public experience", () => {
  // Without a graphics card, the home page's 3D takes most of the time, and a slow machine needs more of it.
  test.describe.configure({ timeout: 60_000 });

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

    for (const name of ["Join the waitlist", "Waitlist"]) {
      await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute(
        "href",
        "https://n8builds.dev/upcoming?interest=cutelyaskme#cutelyaskme",
      );
    }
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

  /** Collects what the landing page saved, newest last. */
  const watchWishes = (page: Page) => {
    const saved: Record<string, unknown>[] = [];
    page.on("response", (response) => {
      if (new URL(response.url()).pathname !== "/api/wishes" || response.status() !== 204) return;
      saved.push(response.request().postDataJSON() as Record<string, unknown>);
    });
    return saved;
  };

  test("landing page remembers what a visitor would love, without their name", async ({ page }) => {
    const saved = watchWishes(page);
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
    // A second idea joins the first.
    await missing.fill("A cooking class");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("“A cooking class” is on our list.")).toBeVisible();

    // The name is for the page only.
    await page.getByLabel("Who are you asking?").fill("Sam");
    await page.getByRole("button", { name: "Heart", exact: true }).click();
    await page.getByRole("button", { name: "I'd buy this one" }).click();
    await expect(page.getByRole("button", { name: "Noted. Thank you!" })).toBeVisible();

    await expect.poll(() => saved.at(-1)?.gift, { timeout: 15_000 }).toBe("locket");
    expect(JSON.stringify(saved)).not.toContain("Sam");
    if (process.env.TURSO_DATABASE_URL) {
      const client = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
      const { rows } = await client.execute({ sql: "SELECT * FROM date_wishes WHERE id = ?", args: [String(saved.at(-1)!.id)] });
      client.close();
      expect(rows).toHaveLength(1);
      expect(JSON.parse(String(rows[0].loved))).toEqual(["tacos", "books"]);
      expect(rows[0]).toMatchObject({ best_part: "laughed", gift: "locket", note: "Roller skating / A cooking class" });
    }
  });

  test("landing page keeps an answer through a failed save and a fresh start", async ({ page }) => {
    const saved = watchWishes(page);
    await page.goto("/");
    await page.getByRole("button", { name: "I'd love that" }).click();
    for (let left = 7; left > 0; left -= 1) await page.getByRole("button", { name: "Not for me" }).click();
    await expect.poll(() => saved.at(-1)?.loved, { timeout: 15_000 }).toEqual(["tacos"]);

    // It only says thank you once the vote is safe. One that never arrived isn't counted, and a second tap sends it.
    const held: Route[] = [];
    await page.route("**/api/wishes", (route) => void held.push(route));
    await page.getByRole("button", { name: "I'd buy this one" }).click();
    await expect(page.getByRole("button", { name: "Sending…" })).toBeVisible();
    await expect.poll(() => held.length).toBe(1);
    await held[0].fulfill({ status: 503 });
    await expect(page.getByText("That didn't go through. Tap it again to send it.")).toBeVisible();
    await page.unroute("**/api/wishes");
    await page.getByRole("button", { name: "I'd buy this one" }).click();
    await expect(page.getByRole("button", { name: "Noted. Thank you!" })).toBeVisible();
    await expect.poll(() => saved.at(-1)?.gift, { timeout: 15_000 }).toBe("locket");

    // Starting over is for fun. The finished round still counts.
    await page.getByRole("button", { name: "Start over" }).click();
    await page.getByRole("button", { name: "Not for me" }).click();
    await page.getByRole("button", { name: "Something new" }).click();
    await expect.poll(() => saved.at(-1)?.bestPart, { timeout: 15_000 }).toBe("new");
    expect(saved.at(-1)).toMatchObject({ loved: ["tacos"], gift: "locket" });
  });

  test("landing page sends what a visitor swiped when they leave halfway", async ({ page }) => {
    const saved = watchWishes(page);
    await page.goto("/");
    await page.getByRole("button", { name: "I'd love that" }).click();
    await expect(page.getByText("2 of 8")).toBeVisible();
    // It would wait eight seconds for the next swipe, but there won't be one.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => saved.at(-1)?.loved, { timeout: 5_000 }).toEqual(["tacos"]);
  });

  test("landing page keeps its place for a keyboard and a screen reader", async ({ page }) => {
    await page.goto("/");
    const deck = page.getByRole("group", { name: /^Date ideas/ });
    const said = page.locator("#build [role=status]");
    await deck.press("ArrowRight");
    await expect(said).toHaveText("Tacos from a truck is on your island. Next: Stars from a hilltop.");
    // The button just pressed goes away each time, so the focus has to move on.
    await page.getByRole("button", { name: "Undo" }).press("Enter");
    await expect(said).toHaveText("Back to Tacos from a truck.");
    await expect(deck).toBeFocused();
    for (let left = 8; left > 0; left -= 1) await deck.press("ArrowRight");
    await expect(page.getByRole("button", { name: "What does it say about me?" })).toBeFocused();
    await page.getByRole("button", { name: "What does it say about me?" }).press("Enter");
    await expect(page.locator("#reflect h2").first()).toBeFocused();
    await page.getByRole("button", { name: "Start over" }).press("Enter");
    await expect(said).toHaveText("Starting over. First: Tacos from a truck.");
    await expect(deck).toBeFocused();
    await page.getByRole("button", { name: "Yes!" }).press("Enter");
    await expect(page.getByRole("link", { name: "See the full invite" })).toBeFocused();
  });

  test("landing page stays at the same stop when the phone is turned", async ({ page }) => {
    await page.goto("/");
    const stop = page.getByRole("group", { name: "Stops" }).getByRole("button").nth(1);
    await stop.click();
    // Safari tells the page about a scroll a moment later. Nobody turns a phone that fast.
    await expect(stop).toHaveAttribute("aria-current", "step");
    const { width, height } = page.viewportSize()!;
    for (const size of [{ width: height, height: width }, { width, height }]) {
      await page.setViewportSize(size);
      // WebKit can take seconds to lay the page out again on a slow machine.
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const night = document.getElementById("night")!;
              return [window.innerWidth, -night.getBoundingClientRect().top / (night.offsetHeight - window.innerHeight)].map((n) => Number(n.toFixed(1)));
            }),
          { timeout: 15_000 },
        )
        .toEqual([size.width, 0.5]);
      await expect(stop).toHaveAttribute("aria-current", "step");
    }
    // At the end there's no page left below to make up for a height that comes late.
    await page.setViewportSize({ width: height, height: width });
    await expect(async () => {
      // Too early, and the page is still on its way back to its stop.
      await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
      await expect(page.locator("[data-tone]")).toHaveAttribute("data-tone", "day", { timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await page.setViewportSize({ width, height });
    await expect
      .poll(() => page.evaluate(() => [window.innerWidth, Math.abs(Math.round(document.getElementById("close")!.getBoundingClientRect().top / 4))]), { timeout: 15_000 })
      .toEqual([width, 0]);
    await expect(page.getByRole("contentinfo")).toBeInViewport();
  });

  test("landing page keeps the field in use on the screen when an app's keyboard opens", async ({ page }) => {
    await page.goto("/");
    const { width, height } = page.viewportSize()!;
    const field = page.getByLabel("Who are you asking?");
    const past = (id: string, by: number) =>
      page.evaluate(([id, by]) => window.scrollBy({ top: document.getElementById(id)!.getBoundingClientRect().top + by, behavior: "instant" }), [id, by] as const);
    // Once the page has seen them pass the booth, it's running.
    await past("booth", 0);
    await expect(page.locator("[data-tone]")).toHaveAttribute("data-tone", "night");
    // A little past the top of the scene, where a thumb would leave it.
    await past("ask", 40);
    await expect(page.locator("[data-tone]")).toHaveAttribute("data-tone", "day");
    await field.focus();
    // In some apps the page gets as short as what the keyboard leaves, and the scenes with it.
    for (const tall of [340, height]) {
      await page.setViewportSize({ width, height: tall });
      await expect
        .poll(
          () =>
            field.evaluate(async (node) => {
              // Two frames on, the page has answered to its new size.
              await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
              const { top, bottom } = node.getBoundingClientRect();
              return [Math.round(document.getElementById("night")!.offsetHeight / 4.3), top >= 0 && bottom <= window.innerHeight];
            }),
          { timeout: 15_000 },
        )
        .toEqual([tall, true]);
    }
  });

  test("landing page doesn't jump when an app's browser hides its bars", async ({ page }) => {
    await page.goto("/");
    // The height the page is laid out for, and how far a visitor is on the way from the night to the photo booth.
    const look = (to?: number) =>
      page.evaluate((to) => {
        const [night, booth] = ["night", "booth"].map((id) => document.getElementById(id)!.getBoundingClientRect());
        const end = night.bottom - window.innerHeight;
        if (to) window.scrollBy({ top: end + (booth.top - end) * to, behavior: "instant" });
        return [Math.round(night.height / 4.3), Number((-end / (booth.top - end)).toFixed(2))];
      }, to);
    await look(0.3);
    // The page has seen them get there.
    await expect(page.locator("[data-tone]")).toHaveAttribute("data-tone", "night");
    const { width, height } = page.viewportSize()!;
    for (const tall of [height + 60, height]) {
      await page.setViewportSize({ width, height: tall });
      await expect.poll(() => look(), { timeout: 15_000 }).toEqual([tall, 0.3]);
    }
  });

  test("landing page shows its island, its words and its swipe with motion on", async ({ page, browserName, isMobile }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    // WebKit has no 3D on a test machine. The page shows a picture of the island there.
    if (browserName === "chromium") {
      await expect(page.locator("canvas").first()).toHaveCSS("opacity", "1", { timeout: 20_000 });
    }
    const card = page.locator("[data-idea-card]");
    await expect(card).toContainText("Tacos from a truck");
    const box = (await card.boundingBox())!;
    const y = box.y + 60;
    if (isMobile && browserName === "chromium") {
      // With a finger, as nearly every visitor does it. Playwright only has a mouse for WebKit.
      const finger = await page.context().newCDPSession(page);
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...xs: number[]) =>
        finger.send("Input.dispatchTouchEvent", { type, touchPoints: xs.map((x) => ({ x, y })) });
      await touch("touchStart", box.x + 100);
      for (let step = 1; step <= 8; step += 1) await touch("touchMove", box.x + 100 + step * 20);
      await touch("touchEnd");
    } else {
      await page.mouse.move(box.x + 100, y);
      await page.mouse.down();
      await page.mouse.move(box.x + 260, y, { steps: 8 });
      await page.mouse.up();
    }
    await expect(card).toContainText("Stars from a hilltop");
    // The words fade between two scenes, so they have to come back in each one.
    for (const id of ["build", "reflect", "ask", "night", "booth", "gift", "close"]) {
      await page.locator(`#${id}`).evaluate((node) => node.scrollIntoView());
      await expect(page.locator(`#${id}[data-panel], #${id} [data-panel]`).first()).toHaveCSS("opacity", "1");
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
    // Four pictures of the night. A blank frame would only have the film's grain in it.
    const colours = await strip.evaluate((node) =>
      [0, 1, 2, 3].map((frame) => {
        const ctx = (node as HTMLCanvasElement).getContext("2d")!;
        const { data } = ctx.getImageData(22 + (frame % 2) * 442, 22 + Math.floor(frame / 2) * 442, 420, 420);
        const seen = new Set<number>();
        for (let i = 0; i < data.length; i += 4) seen.add(((data[i] >> 4) << 8) + ((data[i + 1] >> 4) << 4) + (data[i + 2] >> 4));
        return seen.size;
      }),
    );
    expect(Math.min(...colours)).toBeGreaterThan(200);
    // Their own photos, plain red and plain blue here, take the first frames one after
    // the other. The field empties so the same one can be chosen again.
    const plain = async (colour: string) => {
      const picture = await page.evaluate((fill) => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png").split(",")[1];
      }, colour);
      return { name: "us.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") };
    };
    const redOverBlue = (across: number) =>
      strip.evaluate((node, x) => {
        const canvas = node as HTMLCanvasElement;
        const [red, , blue] = canvas.getContext("2d")!.getImageData(canvas.width * x, canvas.height * 0.2, 1, 1).data;
        return red - blue;
      }, across);
    const photos = page.getByLabel("Use my photos");
    await photos.setInputFiles(await plain("#d81818"));
    await expect.poll(() => redOverBlue(0.25)).toBeGreaterThan(90);
    await expect(photos).toHaveValue("");
    await photos.setInputFiles(await plain("#1818d8"));
    await expect.poll(() => redOverBlue(0.75)).toBeLessThan(-40);
    expect(await redOverBlue(0.25)).toBeGreaterThan(90);
    // The wrong photo can come out again.
    await page.getByRole("button", { name: "Remove my photos" }).click();
    await expect.poll(() => redOverBlue(0.25)).toBeLessThan(90);
    await expect(photos).toBeFocused();
    await page.getByRole("button", { name: "Booth, 1964" }).click();
    if (isMobile) {
      await save.press("Enter");
      const kept = page.getByRole("dialog", { name: "Your picture" });
      await expect(kept.getByRole("img", { name: "Your picture" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(kept).toHaveCount(0);
      await expect(save).toBeFocused();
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
    await ask.getByLabel("Who are you asking?").fill("D’Angelo");
    await expect(ask.getByText("D’Angelo, will you go on a date with me?")).toBeVisible();
    // Keyboard attempts dodge once each and the button answers back.
    await ask.getByRole("button", { name: "No", exact: true }).press("Enter");
    await expect(ask.getByText(/^“.+”$/)).toBeVisible();

    // With motion on, every dodge keeps the whole No button inside the card and off Yes.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const accept = ask.getByRole("button", { name: "Yes!" });
    const decline = ask.getByRole("button", { name: "No", exact: true });
    for (let attempt = 0; attempt < 6; attempt += 1) {
      if (attempt > 0) await decline.press("Enter");
      await page.waitForTimeout(700);
      const [card, yes, button] = await Promise.all([ask.boundingBox(), accept.boundingBox(), decline.boundingBox()]);
      expect(card).not.toBeNull();
      expect(yes).not.toBeNull();
      expect(button).not.toBeNull();
      expect(
        button!.x >= yes!.x + yes!.width ||
          button!.x + button!.width <= yes!.x ||
          button!.y >= yes!.y + yes!.height ||
          button!.y + button!.height <= yes!.y,
      ).toBe(true);
      expect(button!.x).toBeGreaterThanOrEqual(card!.x);
      expect(button!.y).toBeGreaterThanOrEqual(card!.y);
      expect(button!.x + button!.width).toBeLessThanOrEqual(card!.x + card!.width);
      expect(button!.y + button!.height).toBeLessThanOrEqual(card!.y + card!.height);
    }

    await accept.click();
    await expect(ask.getByRole("status")).toContainText("D’Angelo said yes!");
    // It opens beside the page, so the island they built is still there afterwards.
    const opened = page.waitForEvent("popup");
    await ask.getByRole("link", { name: "See the full invite" }).click();
    const invite = await opened;
    await expect(invite).toHaveURL(/\/invite\/D%E2%80%99Angelo$/);
    await expect(invite.getByRole("heading", { level: 1, name: "D’Angelo..." })).toBeVisible();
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
