import { createTransport, withSentry } from "@sentry/cloudflare";
import { afterEach, expect, it, vi } from "vitest";
import { sentryOptions } from "./sentry";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("sends an error without what was looked up, logged or in the address before it", async () => {
  const sent: string[] = [];
  const waiting: Promise<unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
  vi.spyOn(console, "error").mockImplementation(() => {});

  const app: ExportedHandler<{ SENTRY_DSN: string }> = {
    async fetch() {
      await fetch("https://maps.example/search?q=silver+lake");
      console.error("someone@example.com typed silver lake");
      throw new Error("boom");
    },
  };
  const worker = withSentry(
    (env: { SENTRY_DSN: string }) => ({
      ...sentryOptions(env),
      transport: (options) =>
        createTransport(options, async (request) => {
          sent.push(typeof request.body === "string" ? request.body : new TextDecoder().decode(request.body));
          return { statusCode: 200 };
        }),
    }),
    app,
  );
  const context = { waitUntil: (task: Promise<unknown>) => void waiting.push(task), passThroughOnException() {}, props: {} };
  const request = new Request("https://cutelyaskme.example/invite/0b2f6b0e-5d5b?x=1");

  await expect(worker.fetch!(request as never, { SENTRY_DSN: "https://key@o1.ingest.example/1" }, context as never)).rejects.toThrow("boom");
  await Promise.all(waiting);

  const report = sent.join("\n");
  expect(report).toContain("boom");
  expect(report).toContain("https://maps.example/search");
  expect(report).toContain("/invite/[token]");
  for (const secret of ["silver", "someone@example.com", "0b2f6b0e"]) expect(report).not.toContain(secret);
});
