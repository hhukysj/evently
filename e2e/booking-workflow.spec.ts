import { randomBytes, randomUUID } from "node:crypto";
import argon2 from "argon2";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import {
  assertNoUnexpectedHttpFailures,
  classifyHttpFailure,
  formatHttpFailure,
  type BrowserHttpFailure,
  type ExpectedHttpFailure,
} from "./http-diagnostics.js";
import { verifyIntegrationDatabase } from "../apps/api/src/testing/integration-database.js";

const databaseUrl = process.env.EVENTLY_E2E_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("EVENTLY_E2E_DATABASE_URL is required.");
}

const baseURL = "http://127.0.0.1:5174";
const runId = randomUUID();
const emailPrefix = `e2e-booking-${runId}`;
const fixturePassword = randomBytes(24).toString("base64url");
const adminEmail = `${emailPrefix}-admin@example.test`;
const customerEmail = `${emailPrefix}-customer@example.test`;
const unverifiedCustomerEmail = `${emailPrefix}-unverified-customer@example.test`;
const providerEmail = `${emailPrefix}-provider@example.test`;
const providerSlug = `${emailPrefix}-provider`;
let db: Pool | undefined;
let serviceListingId = "";
let safeDatabaseConfirmed = false;

test.describe.configure({ mode: "serial" });

function safeRequestPath(value: string): string {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "<invalid-url>";
  }
}

const diagnostics = new WeakMap<
  Page,
  {
    errors: string[];
    pageErrors: string[];
    failures: string[];
    unexpected: string[];
    expected: ExpectedHttpFailure[];
  }
>();

test.beforeEach(async ({ page }) => {
  const state = {
    errors: [] as string[],
    pageErrors: [] as string[],
    failures: [] as string[],
    unexpected: [] as string[],
    expected: [] as ExpectedHttpFailure[],
  };
  diagnostics.set(page, state);
  page.on("console", (message) => {
    if (message.type() === "error") {
      const text = message
        .text()
        .replace(/([?&]token=)[^&#\s]+/gi, "$1[redacted]");
      if (!text.startsWith("Failed to load resource:")) {
        state.errors.push(text);
      }
    }
  });
  page.on("pageerror", (error) => {
    state.pageErrors.push(error.message);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      const failure: BrowserHttpFailure = {
        status: response.status(),
        method: response.request().method(),
        url: response.url(),
      };
      const formatted = formatHttpFailure(failure);
      if (!classifyHttpFailure(failure, state.expected))
        state.unexpected.push(formatted);
    }
  });
  page.on("requestfailed", (request) => {
    const errorText = request.failure()?.errorText ?? "request failed";
    if (request.method() === "GET" && errorText.includes("net::ERR_ABORTED")) {
      return;
    }
    state.failures.push(
      `${request.method()} ${safeRequestPath(request.url())} ${errorText}`,
    );
  });
});

test.afterEach(async ({ page }, testInfo) => {
  const state = diagnostics.get(page);
  if (state && testInfo.status === testInfo.expectedStatus) {
    expect(state.errors).toEqual([]);
    expect(state.pageErrors).toEqual([]);
    expect(state.failures).toEqual([]);
    assertNoUnexpectedHttpFailures(state.unexpected);
    expect(state.expected).toEqual([]);
  }
});

function expectHttpFailure(
  page: Page,
  expected: Omit<ExpectedHttpFailure, "origin">,
): void {
  const state = diagnostics.get(page);
  if (!state) throw new Error("Browser diagnostics are not initialized.");
  state.expected.push({ ...expected, origin: new URL(page.url()).origin });
}

test.beforeAll(async () => {
  db = new Pool({ connectionString: databaseUrl });
  await verifyIntegrationDatabase(databaseUrl, db);
  safeDatabaseConfirmed = true;

  const passwordHash = await argon2.hash(fixturePassword);
  const adminResult = await db.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, role, email_verified_at)
     VALUES ($1, $2, 'admin', now()) RETURNING id`,
    [adminEmail, passwordHash],
  );
  const adminId = adminResult.rows[0]?.id;
  if (!adminId) throw new Error("Could not create booking E2E admin fixture.");

  const providerResult = await db.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, role, email_verified_at)
     VALUES ($1, $2, 'professional', now()) RETURNING id`,
    [providerEmail, passwordHash],
  );
  const providerUserId = providerResult.rows[0]?.id ?? "";
  if (!providerUserId)
    throw new Error("Could not create booking E2E professional fixture.");

  await db.query(
    `INSERT INTO provider_applications
       (user_id, display_name, description, city, country, status, reviewer_user_id, reviewed_at)
     VALUES ($1, 'Booking E2E Studio', 'Disposable booking workflow provider.', 'Pune', 'India', 'approved', $2, now())`,
    [providerUserId, adminId],
  );
  const profileResult = await db.query<{ id: string }>(
    `INSERT INTO professional_profiles (user_id, display_name, slug, city, country)
     VALUES ($1, 'Booking E2E Studio', $2, 'Pune', 'India') RETURNING id`,
    [providerUserId, providerSlug],
  );
  const profileId = profileResult.rows[0]?.id;
  if (!profileId)
    throw new Error("Could not create booking E2E profile fixture.");

  const listingResult = await db.query<{ id: string }>(
    `INSERT INTO service_listings
       (professional_profile_id, category_slug, title, description, city, region,
        pricing_method, price_amount_paise, currency, publication_status, moderation_status)
     VALUES ($1, 'planning_coordination', 'Booking E2E event planning',
             'Planning and coordination for a disposable browser booking journey.',
             'Pune', 'Maharashtra', 'fixed', 125000, 'INR', 'published', 'visible')
     RETURNING id`,
    [profileId],
  );
  serviceListingId = listingResult.rows[0]?.id ?? "";
  if (!serviceListingId)
    throw new Error("Could not create booking E2E service fixture.");

  await db.query(
    `INSERT INTO users (email, password_hash, role, email_verified_at)
     VALUES ($1, $2, 'customer', now()), ($3, $2, 'customer', now())`,
    [customerEmail, passwordHash, unverifiedCustomerEmail],
  );
});

async function login(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(`You are signed in as ${email}.`)).toBeVisible();
}

async function fillBrief(
  page: Page,
  eventType = "Community festival",
): Promise<void> {
  await page.getByLabel("Event type").fill(eventType);
  await page.getByLabel("Event date").fill("2099-12-31");
  await page.getByLabel("Event timezone (IANA)").fill("Asia/Kolkata");
  await page.getByLabel("Event city").fill("Pune");
  await page.getByLabel("Region or state (optional)").fill("Maharashtra");
  await page.getByLabel("Estimated guest count").fill("80");
}

async function submitBooking(page: Page, eventType: string): Promise<string> {
  await page.goto(`/services/${serviceListingId}`);
  await expect(
    page.getByRole("heading", { name: "Booking E2E event planning" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Request booking" }).click();
  await fillBrief(page, eventType);
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().includes("/api/v1/booking-requests") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Send booking request" }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(201);
  const payload = (await response.json()) as {
    data: { bookingRequest: { id: string } };
  };
  return payload.data.bookingRequest.id;
}

test("customer submits a request, sees the professional response, and competing decisions serialize", async ({
  page,
  browser,
}) => {
  await page.goto(`/services/${serviceListingId}`);
  await page
    .getByRole("link", { name: "Sign in to request this service" })
    .click();
  await page.getByLabel("Email address").fill(customerEmail);
  await page.getByLabel("Password").fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Tell the professional about your event",
    }),
  ).toBeVisible();
  await fillBrief(page);
  const createResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/v1/booking-requests") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Send booking request" }).click();
  const createdResponse = await createResponse;
  expect(createdResponse.status()).toBe(201);
  const createdPayload = (await createdResponse.json()) as {
    data: { bookingRequest: { id: string } };
  };
  const bookingRequestId = createdPayload.data.bookingRequest.id;
  await expect(page.getByText(/not a confirmed booking yet/)).toBeVisible();
  await page.getByRole("link", { name: "View my requests" }).click();
  await expect(page.getByText("Awaiting professional response")).toBeVisible();
  await expect(page.getByText("Community festival")).toBeVisible();

  const providerContext = await browser.newContext({ baseURL });
  try {
    const providerPage = await providerContext.newPage();
    await login(providerPage, providerEmail);
    await providerPage.goto("/professional/booking-requests");
    await expect(providerPage.getByText("Community festival")).toBeVisible();
    await providerPage.getByRole("button", { name: "Accept request" }).click();
    await expect(
      providerPage.getByText("Booking request accepted."),
    ).toBeVisible();

    await page.goto("/booking-requests");
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByText("Accepted by professional")).toBeVisible();

    const customerMessage = `Customer message ${runId}`;
    const customerMessageResponse = page.waitForResponse(
      (response) =>
        response
          .url()
          .includes(`/api/v1/bookings/${bookingRequestId}/messages`) &&
        response.request().method() === "POST",
    );
    await page.getByLabel("Write a message").fill(customerMessage);
    await page.getByRole("button", { name: "Send message" }).click();
    expect((await customerMessageResponse).status()).toBe(201);

    await providerPage.goto("/professional/booking-requests");
    await expect(providerPage.getByText(customerMessage)).toBeVisible();
    const professionalMessage = `Professional reply ${runId}`;
    const professionalMessageResponse = providerPage.waitForResponse(
      (response) =>
        response
          .url()
          .includes(`/api/v1/bookings/${bookingRequestId}/messages`) &&
        response.request().method() === "POST",
    );
    await providerPage.getByLabel("Write a message").fill(professionalMessage);
    await providerPage.getByRole("button", { name: "Send message" }).click();
    expect((await professionalMessageResponse).status()).toBe(201);

    await page.reload();
    await expect(page.getByText(customerMessage)).toBeVisible();
    await expect(page.getByText(professionalMessage)).toBeVisible();
    await providerPage.reload();
    await expect(providerPage.getByText(customerMessage)).toBeVisible();
    await expect(providerPage.getByText(professionalMessage)).toBeVisible();

    await page.getByRole("button", { name: "Cancel booking" }).click();
    const cancellationPrompt = page.getByRole("group", {
      name: "Confirm booking cancellation",
    });
    await expect(cancellationPrompt).toBeVisible();
    await expect(cancellationPrompt).toContainText(
      "mark the request as cancelled and notify the other participant",
    );
    const cancellationResponse = page.waitForResponse(
      (response) =>
        response
          .url()
          .includes(`/api/v1/bookings/${bookingRequestId}/cancel`) &&
        response.request().method() === "POST",
    );
    await cancellationPrompt
      .getByRole("button", { name: "Confirm cancellation" })
      .click();
    expect((await cancellationResponse).status()).toBe(200);
    await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        "Booking cancelled. The other participant has been notified.",
      ),
    ).toBeVisible();

    await page.reload();
    await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
    await providerPage.reload();
    await expect(
      providerPage.getByText("Cancelled", { exact: true }),
    ).toBeVisible();

    const completionRequestId = await submitBooking(
      page,
      "Completion planning request",
    );
    await providerPage.goto("/professional/booking-requests");
    const completionProviderCard = providerPage
      .locator(".booking-request-item")
      .filter({ hasText: "Completion planning request" });
    await expect(completionProviderCard).toBeVisible();
    const completionAcceptResponsePromise = providerPage.waitForResponse(
      (response) =>
        response
          .url()
          .includes(
            `/professional/booking-requests/${completionRequestId}/accept`,
          ) && response.request().method() === "POST",
    );
    await completionProviderCard
      .getByRole("button", { name: "Accept request" })
      .click();
    expect((await completionAcceptResponsePromise).status()).toBe(200);

    await page.goto("/booking-requests");
    const completionCustomerCard = page
      .locator(".booking-request-item")
      .filter({ hasText: "Completion planning request" });
    await expect(completionCustomerCard).toContainText(
      "Accepted by professional",
    );
    const completionResponsePromise = page.waitForResponse(
      (response) =>
        response
          .url()
          .includes(`/api/v1/bookings/${completionRequestId}/complete`) &&
        response.request().method() === "POST",
    );
    await completionCustomerCard
      .getByRole("button", { name: "Mark completed" })
      .click();
    expect((await completionResponsePromise).status()).toBe(200);
    await expect(
      completionCustomerCard.getByText("Completed", { exact: true }),
    ).toBeVisible();

    await page.reload();
    await expect(
      page
        .locator(".booking-request-item")
        .filter({ hasText: "Completion planning request" })
        .getByText("Completed", { exact: true }),
    ).toBeVisible();
    await providerPage.reload();
    await expect(
      providerPage
        .locator(".booking-request-item")
        .filter({ hasText: "Completion planning request" })
        .getByText("Completed", { exact: true }),
    ).toBeVisible();

    const reviewComment = `Verified booking review ${runId}`;
    const reviewForm = page
      .locator(".booking-request-item")
      .filter({ hasText: "Completion planning request" });
    await reviewForm.getByLabel("Rating").selectOption("5");
    await reviewForm.getByLabel("Comment (optional)").fill(reviewComment);
    const reviewResponsePromise = page.waitForResponse(
      (response) =>
        response
          .url()
          .includes(`/api/v1/bookings/${completionRequestId}/review`) &&
        response.request().method() === "POST",
    );
    await reviewForm.getByRole("button", { name: "Submit review" }).click();
    const reviewResponse = await reviewResponsePromise;
    expect(reviewResponse.status()).toBe(201);
    const reviewPayload = (await reviewResponse.json()) as {
      data: { review: { rating: number; comment: string | null } };
    };
    expect(reviewPayload.data.review).toMatchObject({
      rating: 5,
      comment: reviewComment,
    });
    await expect(reviewForm.getByText("Review submitted.")).toBeVisible();

    await page.reload();
    await page.goto(`/services/${serviceListingId}`);
    await expect(
      page.getByRole("heading", { name: "Booking E2E event planning" }),
    ).toBeVisible();
    const verifiedReviews = page.getByRole("region", {
      name: "Verified reviews",
    });
    await expect(verifiedReviews).toContainText(reviewComment);
    await expect(verifiedReviews).toContainText("5 out of 5");
    await expect(verifiedReviews).toContainText("Verified booking");
    await expect(
      page.locator(".public-service-detail-card .public-review-summary").nth(1),
    ).toContainText("5.0 out of 5");
    await expect(
      page.locator(".public-service-detail-card .public-review-summary").nth(1),
    ).toContainText("1 review");

    await page.goto("/terms");
    await expect(
      page.getByRole("heading", { name: "Terms of Service" }),
    ).toBeVisible();
    await page.goto("/privacy");
    await expect(
      page.getByRole("heading", { name: "Privacy Policy" }),
    ).toBeVisible();
    await page.goto("/community-guidelines");
    await expect(
      page.getByRole("heading", { name: "Community Guidelines" }),
    ).toBeVisible();
    await page.goto("/contact");
    await expect(
      page.getByRole("heading", { name: "Contact and Support" }),
    ).toBeVisible();
    await page
      .getByLabel("How can we help?")
      .fill(`Support request from booking E2E ${runId}`);
    const reportResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/api/v1/reports") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Submit report" }).click();
    const reportResponse = await reportResponsePromise;
    expect(reportResponse.status()).toBe(201);
    const reportPayload = (await reportResponse.json()) as {
      data: { report: { status: string; targetType: string } };
    };
    expect(reportPayload.data.report).toMatchObject({
      status: "pending",
      targetType: "support",
    });
    await expect(
      page.getByText("Your report was submitted for review."),
    ).toBeVisible();

    const competingRequestId = await submitBooking(
      page,
      "Concurrent planning request",
    );
    const competingProviderPage = await providerContext.newPage();
    await Promise.all([
      providerPage.goto("/professional/booking-requests"),
      competingProviderPage.goto("/professional/booking-requests"),
    ]);
    const acceptCard = providerPage
      .locator(".booking-request-item")
      .filter({ hasText: "Concurrent planning request" });
    const declineCard = competingProviderPage
      .locator(".booking-request-item")
      .filter({ hasText: "Concurrent planning request" });
    await Promise.all([
      expect(acceptCard).toBeVisible(),
      expect(declineCard).toBeVisible(),
      expect(
        acceptCard.getByRole("button", { name: "Accept request" }),
      ).toBeVisible(),
      expect(
        declineCard.getByRole("button", { name: "Decline request" }),
      ).toBeVisible(),
    ]);
    const acceptResponsePromise = providerPage.waitForResponse(
      (response) =>
        response
          .url()
          .includes(
            `/professional/booking-requests/${competingRequestId}/accept`,
          ) && response.request().method() === "POST",
    );
    const declineResponsePromise = competingProviderPage.waitForResponse(
      (response) =>
        response
          .url()
          .includes(
            `/professional/booking-requests/${competingRequestId}/decline`,
          ) && response.request().method() === "POST",
    );
    await Promise.all([
      acceptCard.getByRole("button", { name: "Accept request" }).click(),
      declineCard.getByRole("button", { name: "Decline request" }).click(),
    ]);
    const [acceptResponse, declineResponse] = await Promise.all([
      acceptResponsePromise,
      declineResponsePromise,
    ]);
    expect([acceptResponse.status(), declineResponse.status()].sort()).toEqual([
      200, 409,
    ]);

    await page.goto("/booking-requests");
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByText("Concurrent planning request")).toBeVisible();
  } finally {
    await providerContext.close();
  }

  await page.goto("/booking-requests");
  expectHttpFailure(page, {
    method: "GET",
    pathname: "/api/v1/professional/booking-requests",
    status: 403,
  });
  const forbiddenStatus = await page.evaluate(async () => {
    const response = await fetch("/api/v1/professional/booking-requests", {
      credentials: "same-origin",
    });
    return response.status;
  });
  expect(forbiddenStatus).toBe(403);
});

test("unverified customers receive a clear booking eligibility error", async ({
  page,
}) => {
  await login(page, unverifiedCustomerEmail);
  await db?.query(
    "UPDATE users SET email_verified_at = NULL WHERE email = $1",
    [unverifiedCustomerEmail],
  );
  await page.goto(`/services/${serviceListingId}`);
  await page.getByRole("button", { name: "Request booking" }).click();
  await fillBrief(page, "Unverified customer request");
  expectHttpFailure(page, {
    method: "POST",
    pathname: "/api/v1/booking-requests",
    status: 403,
  });
  await page.getByRole("button", { name: "Send booking request" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Verify your email before requesting a service",
  );
});

test.afterAll(async () => {
  if (!db) return;
  try {
    if (safeDatabaseConfirmed) {
      const users = await db.query<{ id: string }>(
        "SELECT id FROM users WHERE email LIKE $1",
        [`${emailPrefix}%`],
      );
      const userIds = users.rows.map(({ id }) => id);
      if (userIds.length > 0) {
        const requests = await db.query<{ id: string }>(
          `SELECT id FROM booking_requests
            WHERE customer_user_id = ANY($1::uuid[])
               OR professional_user_id = ANY($1::uuid[])`,
          [userIds],
        );
        const requestIds = requests.rows.map(({ id }) => id);
        const reviews = await db.query<{ id: string }>(
          "SELECT id FROM reviews WHERE booking_request_id = ANY($1::uuid[])",
          [requestIds],
        );
        const reviewIds = reviews.rows.map(({ id }) => id);
        const reports = await db.query<{ id: string }>(
          "SELECT id FROM reports WHERE reporter_user_id = ANY($1::uuid[])",
          [userIds],
        );
        const reportIds = reports.rows.map(({ id }) => id);
        await db.query(
          `DELETE FROM admin_audit_logs
            WHERE review_id = ANY($1::uuid[])
               OR report_id = ANY($2::uuid[])`,
          [reviewIds, reportIds],
        );
        await db.query("DELETE FROM reviews WHERE id = ANY($1::uuid[])", [
          reviewIds,
        ]);
        await db.query("DELETE FROM reports WHERE id = ANY($1::uuid[])", [
          reportIds,
        ]);
        if (requestIds.length > 0) {
          await db.query(
            `DELETE FROM notifications
              WHERE booking_request_id = ANY($1::uuid[])
                 OR message_id IN (
                   SELECT m.id FROM messages m
                   JOIN conversations c ON c.id = m.conversation_id
                   WHERE c.booking_request_id = ANY($1::uuid[])
                 )`,
            [requestIds],
          );
          await db.query(
            "DELETE FROM booking_status_history WHERE booking_request_id = ANY($1::uuid[])",
            [requestIds],
          );
          await db.query(
            `DELETE FROM messages
              WHERE conversation_id IN (
                SELECT id FROM conversations
                WHERE booking_request_id = ANY($1::uuid[])
              )`,
            [requestIds],
          );
          await db.query(
            "DELETE FROM conversations WHERE booking_request_id = ANY($1::uuid[])",
            [requestIds],
          );
          await db.query(
            "DELETE FROM booking_requests WHERE id = ANY($1::uuid[])",
            [requestIds],
          );
        }
        const listings = await db.query<{ id: string }>(
          `SELECT sl.id FROM service_listings sl
             JOIN professional_profiles pp ON pp.id = sl.professional_profile_id
            WHERE pp.user_id = ANY($1::uuid[])`,
          [userIds],
        );
        const listingIds = listings.rows.map(({ id }) => id);
        await db.query(
          `DELETE FROM admin_audit_logs WHERE service_listing_id = ANY($1::uuid[])
             OR actor_user_id = ANY($2::uuid[]) OR target_user_id = ANY($2::uuid[])
             OR actor_user_id_snapshot = ANY($2::uuid[])`,
          [listingIds, userIds],
        );
        await db.query(
          "DELETE FROM sessions WHERE sess->>'userId' = ANY($1::text[])",
          [userIds],
        );
        await db.query(
          "DELETE FROM provider_applications WHERE user_id = ANY($1::uuid[]) OR reviewer_user_id = ANY($1::uuid[])",
          [userIds],
        );
        await db.query(
          "DELETE FROM service_listings WHERE id = ANY($1::uuid[])",
          [listingIds],
        );
        await db.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [
          userIds,
        ]);
      }
    }
  } finally {
    await db.end();
  }
});
