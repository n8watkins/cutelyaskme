import { createClient } from "@libsql/client";
import { execFile } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const databasePath = path.join(
  process.cwd(),
  `.migration-test-${process.pid}-${Math.random().toString(16).slice(2)}.db`,
);
const execFileAsync = promisify(execFile);

/** Every statement of some migrations, in the order the runner would run them. */
async function statementsIn(files: readonly string[]): Promise<string[]> {
  const migrations = await Promise.all(
    files.map((file) => readFile(path.join(process.cwd(), "drizzle", file), "utf8")),
  );
  return migrations.flatMap((sql) =>
    sql
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter(Boolean),
  );
}

afterEach(async () => {
  await rm(databasePath, { force: true });
});

describe("wave 0 migration", () => {
  it("bootstraps a fresh database and remains idempotent", async () => {
    const environment = {
      ...process.env,
      TURSO_DATABASE_URL: `file:${databasePath}`,
      TURSO_AUTH_TOKEN: "",
    };
    await execFileAsync(process.execPath, ["scripts/migrate.mjs"], { env: environment });
    await execFileAsync(process.execPath, ["scripts/migrate.mjs"], { env: environment });

    const client = createClient({ url: `file:${databasePath}` });
    try {
      const tables = await client.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      );
      expect(tables.rows.map((row) => row.name)).toEqual(
        expect.arrayContaining([
          "app_migrations",
          "asks",
          "date_plans",
          "invites",
          "notification_jobs",
          "plan_stops",
          "plan_timezone_backfills",
          "plan_timezone_backfill_manifest",
          "service_budgets",
        ]),
      );
      const migrations = await client.execute("SELECT id FROM app_migrations ORDER BY id");
      expect(migrations.rows.map((row) => row.id)).toEqual([
        "0000_baseline.sql",
        "0001_wave0_foundation.sql",
        "0002_notification_outbox_expansion.sql",
        "0003_plan_timezone_verification.sql",
        "0004_timezone_backfill_manifest.sql",
        "0005_asks.sql",
      ]);
    } finally {
      client.close();
    }
  });

  it("preserves legacy plans while backfilling ordered stops", async () => {
    const client = createClient({ url: `file:${databasePath}` });

    try {
      await client.batch(
        [
          `CREATE TABLE invites (
            id text PRIMARY KEY NOT NULL,
            token text NOT NULL,
            sender_id text NOT NULL,
            recipient_name text NOT NULL,
            recipient_email text NOT NULL
          )`,
          `CREATE TABLE date_plans (
            id text PRIMARY KEY NOT NULL,
            recipient_id text,
            selected_entree text,
            selected_activities text NOT NULL DEFAULT '[]',
            selected_entree_venue text,
            selected_activity_venues text NOT NULL DEFAULT '{}'
          )`,
          `CREATE TABLE push_subscriptions (
            id text PRIMARY KEY NOT NULL,
            user_id text NOT NULL
          )`,
          {
            sql: `INSERT INTO date_plans (
              id,
              selected_entree,
              selected_activities,
              selected_entree_venue,
              selected_activity_venues
            ) VALUES (?, ?, ?, ?, ?)`,
            args: [
              "plan-1",
              "Italian",
              JSON.stringify(["Coffee", "Movie"]),
              JSON.stringify({ id: "dinner", name: "Pasta Place" }),
              JSON.stringify({
                Coffee: { id: "coffee", name: "Cafe" },
                Movie: { id: "movie", name: "Cinema" },
              }),
            ],
          },
        ],
        "write",
      );

      client.close();
      await execFileAsync(process.execPath, ["scripts/migrate.mjs"], {
        env: {
          ...process.env,
          TURSO_DATABASE_URL: `file:${databasePath}`,
          TURSO_AUTH_TOKEN: "",
          LEGACY_PLAN_TIMEZONES: JSON.stringify({
            "plan-1": "America/Los_Angeles",
          }),
        },
      });

      const migratedClient = createClient({ url: `file:${databasePath}` });
      const stops = await migratedClient.execute(
        `SELECT id, position, kind, activity, duration_minutes, venue
         FROM plan_stops
         WHERE plan_id = 'plan-1'
         ORDER BY position`,
      );

      expect(stops.rows).toEqual([
        expect.objectContaining({
          id: "plan-1:activity:0",
          position: 0,
          kind: "activity",
          activity: "Coffee",
          duration_minutes: 45,
          venue: JSON.stringify({ id: "coffee", name: "Cafe" }),
        }),
        expect.objectContaining({
          id: "plan-1:activity:1",
          position: 1,
          kind: "activity",
          activity: "Movie",
          duration_minutes: 120,
          venue: JSON.stringify({ id: "movie", name: "Cinema" }),
        }),
        expect.objectContaining({
          id: "plan-1:entree",
          position: 2,
          kind: "entree",
          activity: "Italian",
          duration_minutes: 75,
          venue: JSON.stringify({ id: "dinner", name: "Pasta Place" }),
        }),
      ]);
      const plans = await migratedClient.execute(
        "SELECT timezone FROM date_plans WHERE id = 'plan-1'",
      );
      expect(plans.rows[0]?.timezone).toBe("America/Los_Angeles");
      const migrations = await migratedClient.execute(
        "SELECT id FROM app_migrations ORDER BY id",
      );
      expect(migrations.rows.map((row) => row.id)).toEqual([
        "0000_baseline.sql",
        "0001_wave0_foundation.sql",
        "0002_notification_outbox_expansion.sql",
        "0003_plan_timezone_verification.sql",
        "0004_timezone_backfill_manifest.sql",
        "0005_asks.sql",
      ]);
      migratedClient.close();
    } finally {
      client.close();
    }
  });

  it("validates a migration on a disposable copy without modifying the snapshot", async () => {
    const client = createClient({ url: `file:${databasePath}` });
    await client.batch(
      [
        `CREATE TABLE invites (
          id text PRIMARY KEY NOT NULL,
          token text NOT NULL,
          sender_id text NOT NULL,
          recipient_name text NOT NULL,
          recipient_email text NOT NULL
        )`,
          `CREATE TABLE date_plans (
            id text PRIMARY KEY NOT NULL,
            recipient_id text,
            selected_entree text,
          selected_activities text NOT NULL DEFAULT '[]',
          selected_entree_venue text,
            selected_activity_venues text NOT NULL DEFAULT '{}'
          )`,
          `CREATE TABLE push_subscriptions (
            id text PRIMARY KEY NOT NULL,
            user_id text NOT NULL
          )`,
        "INSERT INTO date_plans (id, selected_activities) VALUES ('snapshot-plan', '[]')",
      ],
      "write",
    );
    client.close();

    const result = await execFileAsync(
      process.execPath,
      ["scripts/validate-migration-copy.mjs", databasePath],
      {
        env: {
          ...process.env,
          LEGACY_PLAN_TIMEZONES: JSON.stringify({
            "snapshot-plan": "America/New_York",
          }),
        },
      },
    );
    expect(result.stdout).toContain("Validated migration on an isolated copy");

    const original = createClient({ url: `file:${databasePath}` });
    try {
      const migrationTable = await original.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_migrations'",
      );
      expect(migrationTable.rows).toHaveLength(0);
      const plans = await original.execute("SELECT id FROM date_plans");
      expect(plans.rows).toEqual([expect.objectContaining({ id: "snapshot-plan" })]);
    } finally {
      original.close();
    }
  });

  it("validates post-migration plans without requiring historical audit rows", async () => {
    const environment = {
      ...process.env,
      TURSO_DATABASE_URL: `file:${databasePath}`,
      TURSO_AUTH_TOKEN: "",
    };
    await execFileAsync(process.execPath, ["scripts/migrate.mjs"], {
      env: environment,
    });
    const client = createClient({ url: `file:${databasePath}` });
    try {
      await client.execute({
        sql: `
          INSERT INTO date_plans (id, sender_id, timezone, created_at)
          SELECT ?, ?, ?, applied_at
          FROM app_migrations
          WHERE id = '0003_plan_timezone_verification.sql'
        `,
        args: ["post-migration-plan", "sender-1", "America/Chicago"],
      });
    } finally {
      client.close();
    }

    const result = await execFileAsync(
      process.execPath,
      ["scripts/validate-migration-copy.mjs", databasePath],
      { env: process.env },
    );
    expect(result.stdout).toContain("Validated migration on an isolated copy");

    const original = createClient({ url: `file:${databasePath}` });
    try {
      const audits = await original.execute(
        "SELECT plan_id FROM plan_timezone_backfills",
      );
      expect(audits.rows).toHaveLength(0);
      const plan = await original.execute(
        "SELECT timezone FROM date_plans WHERE id = 'post-migration-plan'",
      );
      expect(plan.rows[0]?.timezone).toBe("America/Chicago");
    } finally {
      original.close();
    }
  });

  it("rejects a migrated copy missing a historical timezone audit", async () => {
    const environment = {
      ...process.env,
      TURSO_DATABASE_URL: `file:${databasePath}`,
      TURSO_AUTH_TOKEN: "",
    };
    await execFileAsync(process.execPath, ["scripts/migrate.mjs"], {
      env: environment,
    });
    const client = createClient({ url: `file:${databasePath}` });
    try {
      await client.batch(
        [
          `INSERT INTO date_plans (id, sender_id, timezone, created_at)
           VALUES ('historical-plan', 'sender-1', 'America/New_York', '2000-01-01 00:00:00')`,
          `INSERT INTO plan_timezone_backfills (
             plan_id, previous_timezone, verified_timezone
           ) VALUES ('historical-plan', 'UTC', 'America/New_York')`,
          `INSERT INTO plan_timezone_backfill_manifest (plan_id)
           VALUES ('historical-plan')`,
          "DELETE FROM plan_timezone_backfills WHERE plan_id = 'historical-plan'",
        ],
        "write",
      );
    } finally {
      client.close();
    }

    await expect(
      execFileAsync(
        process.execPath,
        ["scripts/validate-migration-copy.mjs", databasePath],
        { env: process.env },
      ),
    ).rejects.toThrow("Per-plan timezone verification is incomplete");
  });

  it("refuses to adopt a partial foundation schema", async () => {
    const client = createClient({ url: `file:${databasePath}` });
    await client.batch(
      [
        `CREATE TABLE invites (
          id text PRIMARY KEY NOT NULL,
          token text NOT NULL,
          sender_id text NOT NULL,
          recipient_name text NOT NULL,
          recipient_email text NOT NULL
        )`,
        `CREATE TABLE date_plans (
          id text PRIMARY KEY NOT NULL,
          timezone text NOT NULL DEFAULT 'UTC',
          selected_entree text,
          selected_activities text NOT NULL DEFAULT '[]',
          selected_entree_venue text,
          selected_activity_venues text NOT NULL DEFAULT '{}'
        )`,
      ],
      "write",
    );
    client.close();

    await expect(
      execFileAsync(process.execPath, ["scripts/migrate.mjs"], {
        env: {
          ...process.env,
          TURSO_DATABASE_URL: `file:${databasePath}`,
          TURSO_AUTH_TOKEN: "",
        },
      }),
    ).rejects.toThrow("partial foundation schema");

    const unchanged = createClient({ url: `file:${databasePath}` });
    try {
      const planColumns = await unchanged.execute("PRAGMA table_info(date_plans)");
      expect(planColumns.rows.map((row) => row.name)).not.toContain("notification_mode");
      const migrations = await unchanged.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_migrations'",
      );
      expect(migrations.rows).toHaveLength(0);
    } finally {
      unchanged.close();
    }
  });

  it("refuses to reinterpret legacy plans without complete per-plan timezones", async () => {
    const client = createClient({ url: `file:${databasePath}` });
    await client.batch(
      [
        `CREATE TABLE invites (
          id text PRIMARY KEY NOT NULL,
          token text NOT NULL,
          sender_id text NOT NULL,
          recipient_name text NOT NULL,
          recipient_email text NOT NULL
        )`,
        `CREATE TABLE date_plans (
          id text PRIMARY KEY NOT NULL,
          selected_entree text,
          selected_activities text NOT NULL DEFAULT '[]',
          selected_entree_venue text,
          selected_activity_venues text NOT NULL DEFAULT '{}'
        )`,
        `CREATE TABLE push_subscriptions (
          id text PRIMARY KEY NOT NULL,
          user_id text NOT NULL
        )`,
        "INSERT INTO date_plans (id) VALUES ('legacy-plan')",
      ],
      "write",
    );
    client.close();

    await expect(
      execFileAsync(process.execPath, ["scripts/migrate.mjs"], {
        env: {
          ...process.env,
          TURSO_DATABASE_URL: `file:${databasePath}`,
          TURSO_AUTH_TOKEN: "",
          LEGACY_PLAN_TIMEZONES: JSON.stringify({}),
        },
      }),
    ).rejects.toThrow("exactly one entry for every existing plan id");

    const unchanged = createClient({ url: `file:${databasePath}` });
    try {
      const columns = await unchanged.execute("PRAGMA table_info(date_plans)");
      expect(columns.rows.map((row) => row.name)).not.toContain("timezone");
      const plans = await unchanged.execute("SELECT id FROM date_plans");
      expect(plans.rows).toEqual([expect.objectContaining({ id: "legacy-plan" })]);
    } finally {
      unchanged.close();
    }
  });

  it("repairs an already-applied UTC migration with per-plan timezones", async () => {
    const client = createClient({ url: `file:${databasePath}` });
    try {
      await client.batch(
        [
          // The ledger below says 0002 ran as well, so the tables have to look like it.
          ...(await statementsIn([
            "0000_baseline.sql",
            "0002_notification_outbox_expansion.sql",
          ])),
          `CREATE TABLE app_migrations (
            id text PRIMARY KEY NOT NULL,
            applied_at text NOT NULL DEFAULT (datetime('now'))
          )`,
          "INSERT INTO app_migrations (id) VALUES ('0000_baseline.sql'), ('0001_wave0_foundation.sql'), ('0002_notification_outbox_expansion.sql')",
          "INSERT INTO date_plans (id, sender_id, timezone) VALUES ('west-plan', 'sender', 'UTC'), ('east-plan', 'sender', 'UTC')",
        ],
        "write",
      );
    } finally {
      client.close();
    }

    await execFileAsync(process.execPath, ["scripts/migrate.mjs"], {
      env: {
        ...process.env,
        TURSO_DATABASE_URL: `file:${databasePath}`,
        TURSO_AUTH_TOKEN: "",
        LEGACY_PLAN_TIMEZONES: JSON.stringify({
          "west-plan": "America/Los_Angeles",
          "east-plan": "America/New_York",
        }),
      },
    });

    const migrated = createClient({ url: `file:${databasePath}` });
    try {
      const plans = await migrated.execute(
        "SELECT id, timezone FROM date_plans ORDER BY id",
      );
      expect(plans.rows).toEqual([
        expect.objectContaining({ id: "east-plan", timezone: "America/New_York" }),
        expect.objectContaining({ id: "west-plan", timezone: "America/Los_Angeles" }),
      ]);
      const audit = await migrated.execute(
        "SELECT plan_id, previous_timezone, verified_timezone FROM plan_timezone_backfills ORDER BY plan_id",
      );
      expect(audit.rows).toEqual([
        expect.objectContaining({
          plan_id: "east-plan",
          previous_timezone: "UTC",
          verified_timezone: "America/New_York",
        }),
        expect.objectContaining({
          plan_id: "west-plan",
          previous_timezone: "UTC",
          verified_timezone: "America/Los_Angeles",
        }),
      ]);
    } finally {
      migrated.close();
    }
  });

  it("keeps every notification while making room for the ones about asks", async () => {
    const before0005 = [
      "0000_baseline.sql",
      "0002_notification_outbox_expansion.sql",
      "0003_plan_timezone_verification.sql",
      "0004_timezone_backfill_manifest.sql",
    ];
    const everything = `SELECT id, plan_id, invite_id, channel, target_id, kind, status, attempts,
      available_at, sent_at, last_error_code, created_at, updated_at
      FROM notification_jobs ORDER BY id`;
    const client = createClient({ url: `file:${databasePath}` });
    try {
      await client.batch(
        [
          ...(await statementsIn(before0005)),
          `CREATE TABLE app_migrations (
            id text PRIMARY KEY NOT NULL,
            applied_at text NOT NULL DEFAULT (datetime('now'))
          )`,
          `INSERT INTO app_migrations (id) VALUES ('0001_wave0_foundation.sql'),
            ${before0005.map((file) => `('${file}')`).join(", ")}`,
          `INSERT INTO invites (id, token, sender_id, recipient_name, recipient_email)
           VALUES ('invite-1', 'token-1', 'sender-1', 'Sam', 'sam@example.com')`,
          `INSERT INTO date_plans (id, invite_id, sender_id, timezone)
           VALUES ('plan-1', 'invite-1', 'sender-1', 'America/Chicago')`,
          `INSERT INTO notification_jobs (
             id, plan_id, invite_id, channel, target_id, kind, status, attempts,
             available_at, sent_at, last_error_code, created_at, updated_at
           ) VALUES
             ('a', NULL, 'invite-1', 'email', 'email', 'invite_created', 'sent', 1,
              '2026-01-01 00:00:00', '2026-01-01 00:01:00', NULL, '2026-01-01 00:00:00', '2026-01-01 00:01:00'),
             ('b', 'plan-1', NULL, 'email', 'email', 'sender_plan_completed', 'failed', 2,
              '2026-01-02 00:04:00', NULL, 'provider_timeout', '2026-01-02 00:00:00', '2026-01-02 00:02:00'),
             ('c', 'plan-1', NULL, 'push', 'phone-1', 'plan_ready', 'pending', 0,
              '2026-01-03 00:00:00', NULL, NULL, '2026-01-03 00:00:00', '2026-01-03 00:00:00'),
             ('d', 'plan-1', NULL, 'email', 'email', 'date_canceled', 'exhausted', 5,
              '2026-01-04 00:00:00', NULL, 'email_daily_cap', '2026-01-04 00:00:00', '2026-01-04 01:00:00')`,
        ],
        "write",
      );
      const before = await client.execute(everything);
      expect(before.rows).toHaveLength(4);

      await execFileAsync(process.execPath, ["scripts/migrate.mjs"], {
        env: {
          ...process.env,
          TURSO_DATABASE_URL: `file:${databasePath}`,
          TURSO_AUTH_TOKEN: "",
        },
      });

      const after = await client.execute(everything);
      expect(after.rows.map((row) => ({ ...row }))).toEqual(before.rows.map((row) => ({ ...row })));

      const queue = (id: string, kind: string) =>
        client.execute({
          sql: `INSERT INTO notification_jobs (id, invite_id, channel, target_id, kind)
                VALUES (?, 'invite-1', 'email', 'email', ?)`,
          args: [id, kind],
        });
      await queue("e", "ask_answered");
      await queue("f", "ask_declined");
      await expect(queue("g", "something_else")).rejects.toThrow("CHECK constraint failed");
      await expect(queue("h", "invite_created")).rejects.toThrow("UNIQUE constraint failed");
    } finally {
      client.close();
    }
  });
});
