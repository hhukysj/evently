import { defineConfig } from "vitest/config";

const integrationUrl = process.env.EVENTLY_INTEGRATION_DATABASE_URL;

export default defineConfig({
  test: {
    include: integrationUrl
      ? ["src/modules/venues/venues.integration.test.ts"]
      : [],
    passWithNoTests: true,
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
