import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { db, pool } from "./db/client.js";
import { PostgresRateLimitStore } from "./middleware/postgres-rate-limit-store.js";
import {
  DevelopmentEmailDelivery,
  ResendEmailDelivery,
  UnconfiguredEmailDelivery,
} from "./modules/auth/email-delivery.js";
import { PostgresUserRepository } from "./modules/auth/repository.js";
import { PasswordAuthService } from "./modules/auth/service.js";
import { PostgresProviderRepository } from "./modules/providers/repository.js";
import { MarketplaceProviderService } from "./modules/providers/service.js";
import { PostgresServiceListingRepository } from "./modules/service-listings/repository.js";
import { ServiceListingService } from "./modules/service-listings/service.js";
import { PostgresBookingRequestRepository } from "./modules/booking-requests/repository.js";
import { MarketplaceBookingService } from "./modules/booking-requests/service.js";
import { PostgresTrustRepository } from "./modules/trust/repository.js";
import { TrustService } from "./modules/trust/service.js";
import { PostgresVenueRepository } from "./modules/venues/repository.js";
import { VenueService } from "./modules/venues/service.js";
import { PostgresVenueGovernanceRepository } from "./modules/venues/governance.js";
import { VenueGovernanceService } from "./modules/venues/governance-service.js";
import { PostgresEventBriefRepository } from "./modules/event-briefs/repository.js";
import { EventBriefService } from "./modules/event-briefs/service.js";
import { PostgresSupplierRepository } from "./modules/suppliers/repository.js";
import { SupplierService } from "./modules/suppliers/service.js";
import {
  createPostgresSessionStore,
  sessionCookieName,
} from "./middleware/sessions.js";

const secureCookies = env.NODE_ENV === "production";
const developmentLoginRateLimit = (() => {
  const configuredLimit = process.env.EVENTLY_E2E_LOGIN_RATE_LIMIT;
  if (configuredLimit === undefined) return undefined;
  if (env.NODE_ENV !== "development") {
    throw new Error(
      "EVENTLY_E2E_LOGIN_RATE_LIMIT is only allowed in development.",
    );
  }
  const limit = Number(configuredLimit);
  if (!Number.isSafeInteger(limit) || limit < 10 || limit > 1000) {
    throw new Error(
      "EVENTLY_E2E_LOGIN_RATE_LIMIT must be an integer from 10 to 1000.",
    );
  }
  return limit;
})();
const developmentCsrfRateLimit = (() => {
  const configuredLimit = process.env.EVENTLY_E2E_CSRF_RATE_LIMIT;
  if (configuredLimit === undefined) return undefined;
  if (env.NODE_ENV !== "development") {
    throw new Error(
      "EVENTLY_E2E_CSRF_RATE_LIMIT is only allowed in development.",
    );
  }
  const limit = Number(configuredLimit);
  if (!Number.isSafeInteger(limit) || limit < 10 || limit > 1000) {
    throw new Error(
      "EVENTLY_E2E_CSRF_RATE_LIMIT must be an integer from 10 to 1000.",
    );
  }
  return limit;
})();
const testRateLimitNamespace =
  env.NODE_ENV === "development"
    ? env.EVENTLY_TEST_RATE_LIMIT_NAMESPACE
    : undefined;
const sessionStore = createPostgresSessionStore(pool);
const developmentEmailDelivery =
  env.NODE_ENV === "development"
    ? new DevelopmentEmailDelivery(env.NODE_ENV)
    : undefined;
const emailDelivery = developmentEmailDelivery
  ? developmentEmailDelivery
  : new ResendEmailDelivery(
      env.EMAIL_PROVIDER_API_KEY,
      env.EMAIL_FROM,
      env.APP_ORIGIN,
    );
const venueService = new VenueService(new PostgresVenueRepository(db));
const venueGovernanceService = new VenueGovernanceService(
  new PostgresVenueGovernanceRepository(db),
);
const app = createApp(pool, {
  environment: env.NODE_ENV,
  ...(developmentLoginRateLimit === undefined
    ? {}
    : { developmentLoginRateLimit }),
  ...(developmentCsrfRateLimit === undefined
    ? {}
    : { developmentCsrfRateLimit }),
  ...(developmentEmailDelivery
    ? { developmentEmailInbox: developmentEmailDelivery }
    : {}),
  service: new PasswordAuthService(
    new PostgresUserRepository(db),
    emailDelivery.configured ? emailDelivery : new UnconfiguredEmailDelivery(),
  ),
  providerService: new MarketplaceProviderService(
    new PostgresProviderRepository(db),
  ),
  serviceListingService: new ServiceListingService(
    new PostgresServiceListingRepository(db),
  ),
  bookingService: new MarketplaceBookingService(
    new PostgresBookingRequestRepository(db),
  ),
  trustService: new TrustService(new PostgresTrustRepository(db)),
  venueService,
  venueGovernanceService,
  eventBriefService: new EventBriefService(
    new PostgresEventBriefRepository(db),
    venueService,
  ),
  supplierService: new SupplierService(new PostgresSupplierRepository(db)),
  sessionStore,
  sessionSecret: env.SESSION_SECRET,
  appOrigin: env.APP_ORIGIN,
  secureCookies,
  cookieName: sessionCookieName(secureCookies),
  trustProxyHops: env.TRUST_PROXY_HOPS,
  rateLimitStoreFactory: (scope) =>
    new PostgresRateLimitStore(
      pool,
      testRateLimitNamespace ? `${testRateLimitNamespace}:${scope}` : scope,
    ),
});
const server = app.listen(env.PORT, "127.0.0.1", () => {
  console.info(`Evently API listening on port ${env.PORT}`);
});

let shuttingDown = false;

function shutdown(signal: string) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.info(`Received ${signal}; shutting down API`);

  server.close((error) => {
    sessionStore.close();
    if (error) {
      console.error("API server shutdown failed", { errorName: error.name });
      process.exitCode = 1;
    }
    void pool.end().catch((poolError: unknown) => {
      console.error("Database pool shutdown failed", {
        errorName: poolError instanceof Error ? poolError.name : "UnknownError",
      });
      process.exitCode = 1;
    });
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
