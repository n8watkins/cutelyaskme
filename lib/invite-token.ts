import { databaseErrorSummary } from "./log";

/**
 * Catches a failed query that looked an invite up by the token of its link.
 * Drizzle's own error quotes the token, and an uncaught error ends up in the logs.
 */
export function withoutToken(error: unknown): never {
  throw new Error(`Could not read an invite. ${databaseErrorSummary(error)}`);
}
