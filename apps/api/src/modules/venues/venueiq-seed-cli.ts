import { Client } from "pg";
import { verifyIntegrationDatabase } from "../../testing/integration-database.js";
import { seedVenueIqDatabase } from "./venueiq-seed.js";

const approvedUrl =
  "postgresql://evently_verifier@127.0.0.1:5432/evently_verify_clean";

function safeErrorMessage(error: unknown): string {
  if (!(error instanceof Error) || !error.message.trim()) {
    return "Unexpected error; details omitted.";
  }

  const message = error.message.replace(/[\r\n\t]+/g, " ").trim();
  const mayContainSensitiveDetails =
    /\b[a-z][a-z\d+.-]*:\/\/\S+/i.test(message) ||
    /\b(?:password|passwd|pwd|secret|token|host|hostname|user|username|role)\s*[:=]\s*\S+/i.test(
      message,
    ) ||
    /\b(?:password|passwd|pwd|secret|token|host|hostname|user|username|role)\s+["'][^"']+["']/i.test(
      message,
    ) ||
    /\b(?:user|username|role)\s+\S+/i.test(message) ||
    /\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ECONNRESET)\b/i.test(
      message,
    ) ||
    /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/.test(message) ||
    /\[[\da-f:]+\](?::\d+)?/i.test(message);

  return mayContainSensitiveDetails
    ? "Error details omitted because they may contain connection or credential information."
    : message;
}

async function main() {
  const databaseUrl = process.env.EVENTLY_INTEGRATION_DATABASE_URL;
  if (databaseUrl !== approvedUrl) {
    throw new Error(
      "VenueIQ seed requires the exact approved integration target.",
    );
  }
  const password = process.env.PGPASSWORD;
  if (!password) {
    throw new Error("VenueIQ seed requires explicit PGPASSWORD availability.");
  }

  const client = new Client({ connectionString: databaseUrl, password });
  try {
    await client.connect();
    await verifyIntegrationDatabase(
      databaseUrl,
      client,
      process.env,
      databaseUrl,
    );
    const summary = await seedVenueIqDatabase(client);
    console.log("VenueIQ seed completed:", JSON.stringify(summary));
  } finally {
    await client.end().catch(() => undefined);
  }
}

main().catch((error: unknown) => {
  console.error(`VenueIQ seed failed: ${safeErrorMessage(error)}`);
  process.exitCode = 1;
});
