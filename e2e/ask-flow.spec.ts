import { createClient, type Client } from "@libsql/client";
import { expect, test, type Locator, type Page } from "@playwright/test";

// The ask, from both sides. The pages of whoever asks need an account, which CI
// doesn't have, so their half is played in the demo: it's made of the same screens.

/**
 * What Safari says about any <select>, even an empty one: it styles the inside of its
 * own menu and then refuses that. About a style of ours, Chromium says so too.
 */
const ABOUT_ITS_OWN_MENU = /^Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline'/;

/** Everything the page complains about, a blocked style or script included. */
function complaints(page: Page): string[] {
  const found: string[] = [];
  page.on("pageerror", (error) => found.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !ABOUT_ITS_OWN_MENU.test(message.text())) found.push(message.text());
  });
  // The confetti has to stay out of one, see Party.tsx.
  page.on("worker", (worker) => found.push(`started a worker: ${worker.url()}`));
  return found;
}

async function expectNothingWide(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

async function pick(phone: Page | Locator, ...ideas: string[]) {
  const search = phone.getByRole("searchbox");
  for (const idea of ideas) {
    await search.fill(idea);
    await phone.getByRole("button", { name: idea }).first().click();
  }
  await search.fill("");
}

async function comeFrom(phone: Page | Locator, typed: string, area: string) {
  await phone.getByLabel("Where you're coming from").fill(typed);
  await phone.getByRole("button", { name: area, exact: true }).click();
}

const next = (phone: Page | Locator) => phone.getByRole("button", { name: /^Next/ }).click();

test.describe("the demo", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("goes from an ask to a date on both phones", async ({ page }) => {
    const errors = complaints(page);
    await page.goto("/demo");
    await expect(page.getByText("This is a demo.")).toBeVisible();
    const yours = page.getByRole("region", { name: "Your phone" });
    const theirs = page.getByRole("region", { name: "Sam's phone" });
    // A phone shows one of the two at a time, with a button to the other.
    const small = page.viewportSize()!.width < 1024;
    const switchTo = async (name: string) => {
      if (small) await page.getByRole("button", { name }).click();
    };

    await next(yours);
    const days = yours.getByRole("group", { name: /day,/ });
    await days.nth(2).getByRole("button", { name: "Evening" }).click();
    await days.nth(3).getByRole("button", { name: "Evening" }).click();
    await yours.getByRole("button", { name: "Next, with 2 times" }).click();
    await expectNothingWide(page);
    await yours.getByRole("button", { name: "Get my link" }).click();
    await yours.getByRole("button", { name: "Text it to Sam" }).click();

    await switchTo("Now pick up Sam's phone");
    await theirs.getByRole("button", { name: /Alex has a question for you/ }).click();
    await theirs.getByRole("button", { name: "Yes!" }).click();
    await pick(theirs, "Ramen", "Karaoke");
    await next(theirs);
    await theirs.getByRole("button", { name: /Evening/ }).first().click();
    await next(theirs);
    await comeFrom(theirs, "highland", "Highland Park");
    await next(theirs);
    await theirs.getByRole("button", { name: "Send it back to Alex" }).click();
    await expect(theirs.getByRole("heading", { name: "Sent to Alex" })).toBeVisible();

    await switchTo("Back to your phone");
    await expect(yours.getByRole("heading", { name: "Sam said yes!" })).toBeVisible();
    await yours.getByRole("button", { name: "Ramen", pressed: false }).click();
    await next(yours);
    await comeFrom(yours, "mar v", "Mar Vista");
    await yours.getByRole("button", { name: "Find our date" }).click();
    // Dinner first, singing after, both in the middle.
    const best = yours.getByRole("button", { name: /Best match/ });
    await expect(best).toContainText("Koreatown");
    await best.click();
    await expect(yours.getByText("You both picked ramen")).toBeVisible();
    await expectNothingWide(page);
    // What they change on it is still there after a look at another one, until they undo it.
    const times = yours.locator("p[aria-live]").filter({ hasText: "to about" });
    const back = yours.getByRole("button", { name: "Back" });
    const planned = await times.innerText();
    await yours.getByRole("button", { name: "Later" }).click();
    await expect(times).not.toHaveText(planned, { useInnerText: true });
    const changed = await times.innerText();
    await back.click();
    await yours.locator("button.ticket").nth(1).click();
    await expect(times).toBeVisible();
    await back.click();
    await best.click();
    await expect(times).toHaveText(changed, { useInnerText: true });
    await yours.getByRole("button", { name: "Undo my changes" }).click();
    await expect(times).toHaveText(planned, { useInnerText: true });
    await yours.getByRole("button", { name: "Make it a date" }).click();
    await expect(yours.getByRole("heading", { name: "It's a date!" })).toBeVisible();
    await yours.getByRole("button", { name: "Tell Sam" }).click();

    await switchTo("Now pick up Sam's phone");
    await theirs.getByRole("button", { name: /Your date with Alex/ }).click();
    await expect(theirs.getByRole("heading", { name: "It's a date!" })).toBeVisible();
    await expect(theirs.getByText("Karaoke", { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("goes back a screen with the phone's own back button, and then leaves", async ({ page }) => {
    test.skip(page.viewportSize()!.width >= 1024, "A computer shows both phones, so there back just leaves.");
    await page.goto("/ask");
    await page.goto("/demo");
    const yours = page.getByRole("region", { name: "Your phone" });
    await next(yours);
    await expect(yours.getByRole("heading", { name: "When are you free?" })).toBeVisible();
    await page.goBack();
    await expect(yours.getByLabel(/^To/)).toHaveValue("Sam");
    await expect(page).toHaveURL(/\/demo$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/ask$/);
  });
});

test.describe("writing an ask", () => {
  test("comes before signing in, and is still there after leaving", async ({ page }) => {
    const errors = complaints(page);
    await page.goto("/ask");
    await next(page);
    await expect(page.getByText("Who is it for? Write their name on the card.")).toBeVisible();
    await page.getByLabel(/^To/).fill("Sam");
    await page.getByLabel(/^From/).fill("Alex");
    await next(page);
    await expect(page.getByRole("heading", { name: "When are you free?" })).toBeVisible();
    await page.getByRole("group", { name: /day,/ }).nth(4).getByRole("button", { name: "Afternoon" }).click();
    await page.getByRole("button", { name: "Next, with 1 time" }).click();
    await expect(page.getByRole("heading", { name: "Ready for Sam" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Get my link" })).toBeVisible();
    await expectNothingWide(page);

    await page.goto("/ask");
    await expect(page.getByLabel(/^To/)).toHaveValue("Sam");
    await expect(page.getByLabel(/^From/)).toHaveValue("Alex");
    expect(errors).toEqual([]);
  });
});

test.describe("on a slow connection", () => {
  test("keeps the names someone wrote before the page was live", async ({ page }) => {
    let arrive = () => {};
    const scripts = new Promise<void>((resolve) => (arrive = resolve));
    await page.route("**/_next/static/chunks/**/*.js", async (route) => {
      await scripts;
      await route.continue();
    });
    await page.goto("/ask", { waitUntil: "commit" });
    await page.getByLabel(/^To/).pressSequentially("Sam");
    await page.getByLabel(/^From/).pressSequentially("Alex");
    arrive();
    await page.waitForLoadState("load");
    await expect(async () => {
      await next(page);
      await expect(page.getByRole("heading", { name: "When are you free?" })).toBeVisible({ timeout: 500 });
    }).toPass();
    await expect(page.getByText("Sam picks from these")).toBeVisible();
  });
});

test.describe("answering an ask", () => {
  // The times on the card are Los Angeles times, wherever this runs.
  test.use({ timezoneId: "America/Los_Angeles" });

  let client: Client;
  test.beforeAll(async () => {
    client = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN });
    // The local SQLite file is shared with the app server; a remote libSQL
    // database (PLAYWRIGHT_BASE_URL runs) handles its own locking.
    if (process.env.TURSO_DATABASE_URL!.startsWith("file:")) await client.execute("PRAGMA busy_timeout = 5000");
  });
  test.afterAll(() => client.close());

  /** A few days from now in Los Angeles, "YYYY-MM-DD". */
  const day = (from: number) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(Date.now() + from * 86_400_000);

  async function anAsk() {
    const id = crypto.randomUUID();
    const token = crypto.randomUUID();
    await client.batch(
      [
        {
          sql: "INSERT INTO invites (id, token, sender_id, recipient_name, recipient_email) VALUES (?, ?, 'sender-playwright', 'Sam', '')",
          args: [id, token],
        },
        {
          sql: "INSERT INTO asks (invite_id, from_name, look, times, timezone) VALUES (?, 'Alex', 'matcha', ?, 'America/Los_Angeles')",
          args: [id, JSON.stringify([`${day(3)}/evening`, `${day(4)}/afternoon`])],
        },
      ],
      "write",
    );
    return {
      path: `/invite/${token}`,
      saved: async () =>
        (await client.execute({ sql: "SELECT answer, decline_note FROM asks WHERE invite_id = ?", args: [id] })).rows[0],
    };
  }

  test("takes a link and nothing else", async ({ page }) => {
    const errors = complaints(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const ask = await anAsk();
    await page.goto(ask.path);
    await expect(page).toHaveTitle("Alex has a question for you - Cutely Ask Me");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/art\/share\/matcha-ask\.png$/);
    await expectNothingWide(page);
    await page.getByRole("button", { name: "Yes!" }).click();

    await next(page);
    await expect(page.getByText("Pick at least one thing you'd like to do.")).toBeVisible();
    await pick(page, "Ramen", "Mini golf");
    await next(page);
    await page.getByRole("button", { name: /Evening/ }).click();
    await next(page);
    await comeFrom(page, "silver", "Silver Lake");
    await next(page);
    await page.getByRole("button", { name: "Vegetarian" }).click();
    await page.getByLabel("A note for Alex").fill("Yes please");
    // Closing the page halfway doesn't lose any of it.
    await page.reload();
    await expect(page.getByLabel("A note for Alex")).toHaveValue("Yes please");
    await page.getByRole("button", { name: "Send it back to Alex" }).click();
    await expect(page.getByRole("heading", { name: "Sent to Alex" })).toBeVisible();
    await expectNothingWide(page);

    expect(JSON.parse(String((await ask.saved()).answer))).toMatchObject({
      picks: ["ramen", "mini-golf"],
      times: [`${day(3)}/evening`],
      area: { label: "Silver Lake" },
      needs: ["vegetarian"],
      note: "Yes please",
    });
    await page.reload();
    await expect(page.getByRole("heading", { name: "Sent to Alex" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("goes back one screen at a time, also after a reload, and not at all once it's sent", async ({ page }) => {
    const ask = await anAsk();
    const title = (name: string) => expect(page.getByRole("heading", { name })).toBeVisible();
    await page.goto("/ask");
    await page.goto(ask.path);
    await page.getByRole("button", { name: "Yes!" }).click();
    await pick(page, "Ramen");
    await next(page);
    await title("Which of these work?");
    await page.reload();
    await page.getByRole("button", { name: "Back" }).click();
    await title("What sounds fun?");
    await page.goBack();
    await expect(page.getByRole("button", { name: "Yes!" })).toBeVisible();
    await page.goForward();
    await title("What sounds fun?");
    await next(page);
    await page.getByRole("button", { name: /Evening/ }).click();
    await next(page);
    await comeFrom(page, "silver", "Silver Lake");
    await next(page);
    await page.getByRole("button", { name: "Send it back to Alex" }).click();
    await title("Sent to Alex");
    // It went back to where they opened the link, so there's nothing of this left to go back to.
    await expect(page).toHaveURL(new RegExp(`${ask.path}#card$`));
    await page.goBack();
    await expect(page).toHaveURL(/\/ask$/);
  });

  test("starts the next screen at the top", async ({ page }) => {
    // Low enough that Yes is below the fold, so they have scrolled when they tap it.
    await page.setViewportSize({ width: 360, height: 480 });
    const ask = await anAsk();
    await page.goto(ask.path);
    const atTheTop = () => expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(0);
    await page.getByRole("button", { name: "Yes!" }).click();
    await expect(page.getByRole("heading", { name: "What sounds fun?" })).toBeFocused();
    await atTheTop();
    await page.evaluate(() => window.scrollTo(0, 400));
    // Going back, the browser puts them where they were.
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByRole("button", { name: "Yes!" })).toBeInViewport();
  });

  test("can be a kind no", async ({ page }) => {
    const ask = await anAsk();
    await page.goto(ask.path);
    await page.getByRole("button", { name: "I really can't make it" }).click();
    await page.getByLabel("A note for Alex").fill("I'm seeing someone, but thank you");
    await page.getByRole("button", { name: "Let Alex know" }).click();
    await expect(page.getByRole("heading", { name: "Alex knows" })).toBeVisible();
    expect((await ask.saved()).decline_note).toBe("I'm seeing someone, but thank you");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Alex knows" })).toBeVisible();
  });

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`never puts No on top of Yes (reduced motion: ${reducedMotion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      // The narrowest phone leaves the least room.
      if (page.viewportSize()!.width < 500) await page.setViewportSize({ width: 320, height: 568 });
      const ask = await anAsk();
      await page.goto(ask.path);
      const yes = page.getByRole("button", { name: "Yes!" });
      // What it says changes with every try, so it's found by not being the other two.
      const no = page.locator("button.no-button");
      const real = page.getByRole("button", { name: "I really can't make it" });
      for (let attempt = 0; attempt <= 12; attempt += 1) {
        if (attempt > 0) await no.press("Enter");
        // It bounces on the way, so look once it's there.
        await expect(async () => {
          const [a, b, c] = await Promise.all([yes.boundingBox(), no.boundingBox(), real.boundingBox()]);
          // Yes and No have a white edge of 3.5 pixels each around what's measured here.
          for (const [other, edges] of [[a!, 7], [c!, 0]] as const) {
            const apart =
              other.x + other.width + edges <= b!.x ||
              b!.x + b!.width + edges <= other.x ||
              other.y + other.height + edges <= b!.y ||
              b!.y + b!.height + edges <= other.y;
            expect(apart, `try ${attempt}`).toBe(true);
          }
          expect(b!.x).toBeGreaterThanOrEqual(0);
          expect(b!.x + b!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
        }).toPass({ timeout: 3_000 });
      }
    });
  }
});
