import { createClient, type Client } from "@libsql/client";
import { rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PlanAccessRecord } from "./plan-access";
import { mintPlanCapability, verifyPlanCapability } from "./plan-capability";
import { claimPlanRecipient, mayClaimPlan } from "./plan-claim";

const databasePath = path.join(
  process.cwd(),
  `.plan-claim-test-${process.pid}-${Math.random().toString(16).slice(2)}.db`,
);
let client: Client;

beforeEach(async () => {
  client = createClient({ url: `file:${databasePath}` });
  await client.batch(
    [
      `CREATE TABLE invites (
        id text PRIMARY KEY NOT NULL,
        capability_version integer DEFAULT 1 NOT NULL
      )`,
      `CREATE TABLE date_plans (
        id text PRIMARY KEY NOT NULL,
        invite_id text,
        recipient_id text
      )`,
      "INSERT INTO invites (id) VALUES ('invite-1')",
      "INSERT INTO date_plans (id, invite_id) VALUES ('plan-1', 'invite-1')",
    ],
    "write",
  );
});

afterEach(async () => {
  client.close();
  await rm(databasePath, { force: true });
});

describe("claimPlanRecipient", () => {
  it("claims once, rotates capabilities once, and returns the winner thereafter", async () => {
    const first = await claimPlanRecipient("plan-1", "invite-1", "recipient-1", client);
    const second = await claimPlanRecipient("plan-1", "invite-1", "recipient-2", client);

    expect(first).toEqual({
      claimed: true,
      recipientId: "recipient-1",
      capabilityVersion: 2,
    });
    expect(second).toEqual({
      claimed: false,
      recipientId: "recipient-1",
      capabilityVersion: 2,
    });
  });

  it("does not claim a plan through the wrong invite", async () => {
    await expect(
      claimPlanRecipient("plan-1", "invite-other", "recipient-1", client),
    ).rejects.toThrow("Plan claim state was not found");

    const row = await client.execute(
      "SELECT recipient_id FROM date_plans WHERE id = 'plan-1'",
    );
    expect(row.rows[0]?.recipient_id).toBeNull();
  });
});

describe("mayClaimPlan", () => {
  const plan: PlanAccessRecord = {
    id: "plan-1",
    senderId: "asker-1",
    recipientId: null,
    inviteId: "invite-1",
    capabilityVersion: 2,
  };
  const emailAddresses = [
    { emailAddress: "sam@example.com", verification: { status: "verified" } },
  ];
  const cookie = (changes: { planId?: string; inviteId?: string; capabilityVersion?: number } = {}) => {
    const secret = "test-secret-with-at-least-thirty-two-bytes";
    const result = verifyPlanCapability(
      mintPlanCapability(
        {
          planId: plan.id,
          inviteId: plan.inviteId!,
          capabilityVersion: plan.capabilityVersion,
          expiresAt: Date.now() + 60_000,
          ...changes,
        },
        secret,
      ),
      secret,
    );
    if (!result.valid) throw new Error("Test cookie did not verify");
    return result.claims;
  };

  it("lets whoever holds the cookie claim a plan that was sent by link", () => {
    expect(mayClaimPlan(plan, "", { userId: "sam-1", emailAddresses, capability: cookie() })).toBe(true);
  });

  it("turns a stranger away, whatever cookie they bring", () => {
    const stranger = { userId: "stranger-1", emailAddresses };
    expect(mayClaimPlan(plan, "", stranger)).toBe(false);
    expect(mayClaimPlan(plan, "", { ...stranger, capability: cookie({ planId: "plan-2" }) })).toBe(false);
    expect(mayClaimPlan(plan, "", { ...stranger, capability: cookie({ inviteId: "invite-2" }) })).toBe(false);
    expect(mayClaimPlan(plan, "", { ...stranger, capability: cookie({ capabilityVersion: 1 }) })).toBe(false);
  });

  it("never gives the asker their own plan, even with the cookie", () => {
    expect(mayClaimPlan(plan, "", { userId: "asker-1", emailAddresses, capability: cookie() })).toBe(false);
  });

  it("leaves a plan with whoever has it", () => {
    const taken = { ...plan, recipientId: "sam-1" };
    expect(mayClaimPlan(taken, "", { userId: "sam-2", emailAddresses, capability: cookie() })).toBe(false);
  });

  it("still goes by the address when an invite was sent to one", () => {
    const viewer = { userId: "sam-1", emailAddresses };
    expect(mayClaimPlan(plan, "sam@example.com", viewer)).toBe(true);
    expect(mayClaimPlan(plan, "alex@example.com", { ...viewer, capability: cookie() })).toBe(false);
  });
});
