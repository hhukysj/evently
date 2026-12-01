import { randomBytes, randomUUID } from "node:crypto";
import argon2 from "argon2";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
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
const emailPrefix = `e2e-lifecycle-${runId}`;
const fixturePassword = randomBytes(24).toString("base64url");
const applicantEmail = `${emailPrefix}-applicant@example.test`;
const buyerEmail = `${emailPrefix}-buyer@example.test`;
const adminEmail = `${emailPrefix}-admin@example.test`;
const listingTitle = `Lifecycle event planning ${runId}`;
const eventType = `Lifecycle event ${runId}`;
const reviewComment = `Lifecycle review ${runId}`;
const reportDescription = `Lifecycle support report ${runId}`;
let db: Pool | undefined;
let safeDatabaseConfirmed = false;
let serviceListingId = "";

test.describe.configure({ mode: "serial" });

function safeRequestPath(value: string): string {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "<invalid-url>";
  }
}

type BrowserDiagnostics = {
  errors: string[];
  pageErrors: string[];
  failures: string[];
  unexpected: string[];
  expected: ExpectedHttpFailure[];
};

const diagnostics = new WeakMap<Page, BrowserDiagnostics>();

function attachDiagnostics(page: Page): void {
  const state: BrowserDiagnostics = {
    errors: [],
    pageErrors: [],
    failures: [],
    unexpected: [],
    expected: [],
  };
  diagnostics.set(page, state);
  page.on("console", (message) => {
    if (message.type() === "error") {
      const text = message
        .text()
        .replace(/([?&]token=)[^&#\s]+/gi, "$1[redacted]");
      if (!text.startsWith("Failed to load resource:")) state.errors.push(text);
    }
  });
  page.on("pageerror", (error) => state.pageErrors.push(error.message));
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const failure: BrowserHttpFailure = {
      status: response.status(),
      method: response.request().method(),
      url: response.url(),
    };
    const formatted = formatHttpFailure(failure);
    if (!classifyHttpFailure(failure, state.expected)) {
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
}

test.beforeEach(async ({ page }) => attachDiagnostics(page));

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

test.beforeAll(async () => {
  db = new Pool({ connectionString: databaseUrl });
  await verifyIntegrationDatabase(databaseUrl, db);
  safeDatabaseConfirmed = true;

  const passwordHash = await argon2.hash(fixturePassword);
  const admin = await db.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, role, email_verified_at)
     VALUES ($1, $2, 'admin', now()) RETURNING id`,
    [adminEmail, passwordHash],
  );
  if (!admin.rows[0]?.id) {
    throw new Error("Could not create the lifecycle administrator fixture.");
  }
});

async function registerAndVerify(page: Page, email: string): Promise<void> {
  await page.goto("/register");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(fixturePassword);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByText(/If this address can be registered/),
  ).toBeVisible();

  const inboxEntry = page.locator(".inbox-list li").filter({ hasText: email });
  const verificationLink = inboxEntry.getByRole("link", {
    name: "Open local link",
  });
  await expect(verificationLink).toBeVisible();
  await verificationLink.click();
  await expect(
    page.getByRole("button", { name: "Verify email" }),
  ).toBeVisible();
  const verificationResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/auth/verify-email") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Verify email" }).click();
  expect((await verificationResponsePromise).status()).toBe(200);
  await expect(
    page.getByText(/If the verification link was valid, it is complete/),
  ).toBeVisible();
  await page.evaluate(() =>
    window.history.replaceState({}, "", "/verify-email"),
  );
}

async function login(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(`You are signed in as ${email}.`)).toBeVisible();
}

test("customer onboarding, provider approval, public discovery, and trust moderation work end to end", async ({
  page,
  browser,
}) => {
  await registerAndVerify(page, applicantEmail);
  await login(page, applicantEmail);
  await page.reload();
  await expect(
    page
      .getByRole("navigation", { name: "Account navigation" })
      .getByText(applicantEmail),
  ).toBeVisible();

  await page.goto("/provider/apply");
  await page
    .getByLabel("Business or display name")
    .fill(`Lifecycle Studio ${runId}`);
  await page.getByLabel("Event organizer").check();
  await page
    .getByLabel("Briefly describe your services")
    .fill("Planning and coordination for community events and celebrations.");
  await page.getByLabel("City", { exact: true }).fill("Pune");
  await page.getByLabel("Region or state").fill("Maharashtra");
  await page.getByLabel("Country").fill("India");
  const applicationResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/provider-applications") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Submit application" }).click();
  expect((await applicationResponsePromise).status()).toBe(201);
  await expect(
    page.getByRole("heading", { name: "Application under review" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "Your application is pending admin review.",
  );

  const adminContext = await browser.newContext({ baseURL });
  let buyerContext: BrowserContext | undefined;
  try {
    const adminPage = await adminContext.newPage();
    attachDiagnostics(adminPage);
    buyerContext = await browser.newContext({ baseURL });
    const buyerPage = await buyerContext.newPage();
    attachDiagnostics(buyerPage);

    await login(adminPage, adminEmail);
    await adminPage.goto("/admin/provider-applications");
    const applicantCard = adminPage
      .locator(".application-list-item")
      .filter({ hasText: applicantEmail });
    await expect(applicantCard).toBeVisible();
    await applicantCard.click();
    const approvalResponsePromise = adminPage.waitForResponse(
      (response) =>
        response.url().includes("/api/v1/admin/provider-applications/") &&
        response.url().endsWith("/approve") &&
        response.request().method() === "POST",
    );
    await adminPage
      .getByRole("button", { name: "Approve application" })
      .click();
    expect((await approvalResponsePromise).status()).toBe(200);
    await expect(
      adminPage.getByText(
        "Application approved and professional profile created.",
      ),
    ).toBeVisible();

    // Approval rotates the applicant's prior session; sign in with the promoted role.
    await login(page, applicantEmail);
    await page.goto("/professional/profile");
    await page.getByLabel("Display name").fill(`Lifecycle Studio ${runId}`);
    await page
      .getByLabel("Headline")
      .fill("Thoughtful planning for local celebrations");
    await page
      .getByLabel("Bio")
      .fill(
        "A local event planning team focused on clear, practical coordination.",
      );
    await page.getByLabel("City").fill("Pune");
    await page.getByLabel("Region or state").fill("Maharashtra");
    await page.getByLabel("Country").fill("India");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText("Profile changes saved.")).toBeVisible();

    await page.goto("/professional/services");
    await page.getByRole("button", { name: "Create a service" }).click();
    await page.getByLabel("Service title").fill(listingTitle);
    await page
      .getByLabel("Description")
      .fill(
        "Local planning support for community gatherings and celebrations.",
      );
    await page.getByLabel("City").fill("Pune");
    await page.getByLabel("Region or state").fill("Maharashtra");
    const listingResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/api/v1/professional/service-listings") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Create service" }).click();
    const listingResponse = await listingResponsePromise;
    expect(listingResponse.status()).toBe(201);
    const listingPayload = (await listingResponse.json()) as {
      data: { listing: { id: string } };
    };
    serviceListingId = listingPayload.data.listing.id;
    await expect(page.getByText("Service listing created.")).toBeVisible();
    const listingCard = page
      .locator(".service-list-card")
      .filter({ hasText: listingTitle });
    page.once("dialog", (dialog) => dialog.accept());
    await listingCard.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Service published.")).toBeVisible();

    await buyerPage.goto("/services");
    const discoveredService = buyerPage
      .locator(".public-service-card")
      .filter({ hasText: listingTitle });
    await expect(discoveredService).toBeVisible();
    await discoveredService
      .getByRole("link", { name: "View service details" })
      .click();
    await expect(
      buyerPage.getByRole("heading", { name: listingTitle }),
    ).toBeVisible();
    await expect(
      buyerPage
        .locator(".public-service-detail-card .public-review-summary")
        .nth(1)
        .getByText("No reviews yet", { exact: true }),
    ).toBeVisible();

    await registerAndVerify(buyerPage, buyerEmail);
    await login(buyerPage, buyerEmail);
    await buyerPage.goto(`/services/${serviceListingId}`);
    await buyerPage.getByRole("button", { name: "Request booking" }).click();
    await buyerPage.getByLabel("Event type").fill(eventType);
    await buyerPage.getByLabel("Event date").fill("2099-12-31");
    await buyerPage.getByLabel("Event timezone (IANA)").fill("Asia/Kolkata");
    await buyerPage.getByLabel("Event city").fill("Pune");
    await buyerPage
      .getByLabel("Region or state (optional)")
      .fill("Maharashtra");
    await buyerPage.getByLabel("Estimated guest count").fill("60");
    const bookingResponsePromise = buyerPage.waitForResponse(
      (response) =>
        response.url().includes("/api/v1/booking-requests") &&
        response.request().method() === "POST",
    );
    await buyerPage
      .getByRole("button", { name: "Send booking request" })
      .click();
    const bookingResponse = await bookingResponsePromise;
    expect(bookingResponse.status()).toBe(201);
    const bookingPayload = (await bookingResponse.json()) as {
      data: { bookingRequest: { id: string } };
    };
    const bookingId = bookingPayload.data.bookingRequest.id;

    await page.goto("/professional/booking-requests");
    const providerBookingCard = page
      .locator(".booking-request-item")
      .filter({ hasText: eventType });
    await expect(providerBookingCard).toBeVisible();
    const acceptResponsePromise = page.waitForResponse(
      (response) =>
        response
          .url()
          .includes(`/professional/booking-requests/${bookingId}/accept`) &&
        response.request().method() === "POST",
    );
    await providerBookingCard
      .getByRole("button", { name: "Accept request" })
      .click();
    expect((await acceptResponsePromise).status()).toBe(200);

    await buyerPage.goto("/booking-requests");
    const customerBookingCard = buyerPage
      .locator(".booking-request-item")
      .filter({ hasText: eventType });
    await expect(customerBookingCard).toContainText("Accepted by professional");
    const completionResponsePromise = buyerPage.waitForResponse(
      (response) =>
        response.url().includes(`/api/v1/bookings/${bookingId}/complete`) &&
        response.request().method() === "POST",
    );
    await customerBookingCard
      .getByRole("button", { name: "Mark completed" })
      .click();
    expect((await completionResponsePromise).status()).toBe(200);
    await customerBookingCard.getByLabel("Rating").selectOption("5");
    await customerBookingCard
      .getByLabel("Comment (optional)")
      .fill(reviewComment);
    const reviewResponsePromise = buyerPage.waitForResponse(
      (response) =>
        response.url().includes(`/api/v1/bookings/${bookingId}/review`) &&
        response.request().method() === "POST",
    );
    await customerBookingCard
      .getByRole("button", { name: "Submit review" })
      .click();
    expect((await reviewResponsePromise).status()).toBe(201);
    await expect(
      customerBookingCard.getByText("Review submitted."),
    ).toBeVisible();

    await buyerPage.goto("/contact");
    await buyerPage
      .getByLabel("How can we help?")
      .fill(`${reportDescription}: please review this support request.`);
    const reportResponsePromise = buyerPage.waitForResponse(
      (response) =>
        response.url().includes("/api/v1/reports") &&
        response.request().method() === "POST",
    );
    await buyerPage.getByRole("button", { name: "Submit report" }).click();
    expect((await reportResponsePromise).status()).toBe(201);
    await expect(
      buyerPage.getByText("Your report was submitted for review."),
    ).toBeVisible();

    await adminPage.goto("/admin/trust");
    const reviewCard = adminPage
      .locator(".trust-queue-card")
      .filter({ hasText: reviewComment });
    await expect(reviewCard).toBeVisible();
    await reviewCard
      .getByLabel("Moderation reason")
      .fill("Automated lifecycle moderation test.");
    await reviewCard.getByRole("button", { name: "Hide review" }).click();
    await expect(adminPage.getByText("Review hidden.")).toBeVisible();

    await buyerPage.goto(`/services/${serviceListingId}`);
    await expect(
      buyerPage
        .getByRole("region", { name: "Verified reviews" })
        .getByText(reviewComment),
    ).toHaveCount(0);
    await expect(
      buyerPage
        .locator(".public-service-detail-card .public-review-summary")
        .nth(1)
        .getByText("No reviews yet", { exact: true }),
    ).toBeVisible();

    const reportCard = adminPage
      .locator(".trust-queue-card")
      .filter({ hasText: reportDescription });
    await expect(reportCard).toBeVisible();
    await reportCard.getByRole("button", { name: "Resolve" }).click();
    await expect(adminPage.getByText("Report resolved.")).toBeVisible();
    await expect(reportCard).toContainText("resolved");
  } finally {
    await adminContext.close();
    if (buyerContext) await buyerContext.close();
  }
});

test.afterAll(async () => {
  if (!db) return;
  try {
    if (!safeDatabaseConfirmed) return;
    const users = await db.query<{ id: string }>(
      "SELECT id FROM users WHERE email LIKE $1",
      [`${emailPrefix}%`],
    );
    const userIds = users.rows.map(({ id }) => id);
    if (userIds.length === 0) return;

    const requests = await db.query<{ id: string }>(
      `SELECT id FROM booking_requests
        WHERE customer_user_id = ANY($1::uuid[])
           OR professional_user_id = ANY($1::uuid[])`,
      [userIds],
    );
    const requestIds = requests.rows.map(({ id }) => id);
    const listings = await db.query<{ id: string }>(
      `SELECT sl.id FROM service_listings sl
         JOIN professional_profiles pp ON pp.id = sl.professional_profile_id
        WHERE pp.user_id = ANY($1::uuid[])`,
      [userIds],
    );
    const listingIds = listings.rows.map(({ id }) => id);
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
           OR report_id = ANY($2::uuid[])
           OR service_listing_id = ANY($3::uuid[])
           OR actor_user_id = ANY($4::uuid[])
           OR target_user_id = ANY($4::uuid[])
           OR actor_user_id_snapshot = ANY($4::uuid[])`,
      [reviewIds, reportIds, listingIds, userIds],
    );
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
    }
    await db.query("DELETE FROM reviews WHERE id = ANY($1::uuid[])", [
      reviewIds,
    ]);
    await db.query("DELETE FROM reports WHERE id = ANY($1::uuid[])", [
      reportIds,
    ]);
    if (requestIds.length > 0) {
      await db.query(
        `DELETE FROM messages WHERE conversation_id IN (
           SELECT id FROM conversations WHERE booking_request_id = ANY($1::uuid[])
         )`,
        [requestIds],
      );
      await db.query(
        "DELETE FROM conversations WHERE booking_request_id = ANY($1::uuid[])",
        [requestIds],
      );
      await db.query(
        "DELETE FROM booking_status_history WHERE booking_request_id = ANY($1::uuid[])",
        [requestIds],
      );
      await db.query(
        "DELETE FROM booking_requests WHERE id = ANY($1::uuid[])",
        [requestIds],
      );
    }
    await db.query("DELETE FROM service_listings WHERE id = ANY($1::uuid[])", [
      listingIds,
    ]);
    await db.query(
      "DELETE FROM professional_profiles WHERE user_id = ANY($1::uuid[])",
      [userIds],
    );
    await db.query(
      "DELETE FROM provider_applications WHERE user_id = ANY($1::uuid[]) OR reviewer_user_id = ANY($1::uuid[])",
      [userIds],
    );
    await db.query(
      "DELETE FROM sessions WHERE sess->>'userId' = ANY($1::text[])",
      [userIds],
    );
    await db.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [userIds]);
  } finally {
    await db.end();
  }
});
