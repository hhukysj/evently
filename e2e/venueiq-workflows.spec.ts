import { randomBytes, randomUUID } from "node:crypto";
import argon2 from "argon2";
import { expect, test, type Page } from "@playwright/test";
import { venueImportCsvHeaders } from "@evently/shared";
import { Pool } from "pg";
import { verifyIntegrationDatabase } from "../apps/api/src/testing/integration-database.js";

const databaseUrl = process.env.EVENTLY_E2E_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("EVENTLY_E2E_DATABASE_URL is required.");
}

const baseURL = "http://127.0.0.1:5174";
const runId = randomUUID();
const emailPrefix = `e2e-venueiq-${runId}`;
const fixturePassword = randomBytes(24).toString("base64url");
const adminEmail = `${emailPrefix}-admin@example.test`;
const customerEmail = `${emailPrefix}-customer@example.test`;
const supplierEmail = `${emailPrefix}-supplier@example.test`;
const briefTitle = `E2E event brief ${runId}`;
const briefVenueName = `000 E2E brief venue ${runId}`;
const claimVenueName = `000 E2E claim venue ${runId}`;
const csvVenueName = `E2E CSV venue ${runId}`;
const csvHallName = `E2E CSV hall ${runId}`;
const csvFileName = `venueiq-e2e-${runId}.csv`;

let db: Pool | undefined;
let adminId: string | undefined;
let customerId: string | undefined;
let supplierId: string | undefined;
let supplierProfileId: string | undefined;
let briefVenueId: string | undefined;
let supplierVenueId: string | undefined;
let safeDatabaseConfirmed = false;

test.describe.configure({ mode: "serial" });

async function login(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(`You are signed in as ${email}.`)).toBeVisible();
}

async function seedUser(
  email: string,
  role: "admin" | "customer" | "professional",
  passwordHash: string,
): Promise<string> {
  if (!db) throw new Error("E2E database connection is unavailable.");
  const result = await db.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, role, email_verified_at)
     VALUES ($1, $2, $3, now())
     RETURNING id`,
    [email, passwordHash, role],
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error(`Could not create the ${role} E2E fixture.`);
  return id;
}

async function seedVenue(name: string): Promise<string> {
  if (!db) throw new Error("E2E database connection is unavailable.");
  const result = await db.query<{ id: string }>(
    `INSERT INTO venues (name, city, area, category)
     VALUES ($1, 'Pune', 'E2E test area', 'business_hotel')
     RETURNING id`,
    [name],
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Could not create the venue E2E fixture.");
  return id;
}

test.beforeAll(async () => {
  db = new Pool({ connectionString: databaseUrl });
  await verifyIntegrationDatabase(databaseUrl, db);
  safeDatabaseConfirmed = true;

  const passwordHash = await argon2.hash(fixturePassword);
  adminId = await seedUser(adminEmail, "admin", passwordHash);
  customerId = await seedUser(customerEmail, "customer", passwordHash);
  supplierId = await seedUser(supplierEmail, "professional", passwordHash);
  briefVenueId = await seedVenue(briefVenueName);
  supplierVenueId = await seedVenue(claimVenueName);

  const application = await db.query(
    `INSERT INTO provider_applications
       (user_id, display_name, description, city, country, status,
        reviewer_user_id, reviewed_at)
     VALUES ($1, $2, 'E2E fixture for venue claim review.', 'Pune', 'India',
             'approved', $3, now())`,
    [supplierId, `E2E supplier ${runId}`, adminId],
  );
  if (application.rowCount !== 1) {
    throw new Error("Could not create the approved supplier application.");
  }
  const profile = await db.query<{ id: string }>(
    `INSERT INTO professional_profiles
       (user_id, display_name, slug, city, country)
     VALUES ($1, $2, $3, 'Pune', 'India')
     RETURNING id`,
    [supplierId, `E2E supplier ${runId}`, `e2e-supplier-${runId}`],
  );
  supplierProfileId = profile.rows[0]?.id;
  if (!supplierProfileId) {
    throw new Error("Could not create the approved supplier profile.");
  }
});

test.afterAll(async () => {
  if (!db) return;
  try {
    if (!safeDatabaseConfirmed) return;

    const fixtureUserIds = [adminId, customerId, supplierId].filter(
      (id): id is string => id !== undefined,
    );
    const briefRows = customerId
      ? await db.query<{ id: string }>(
          "SELECT id FROM event_briefs WHERE customer_id = $1 AND event_name = $2",
          [customerId, briefTitle],
        )
      : { rows: [] };
    const briefIds = briefRows.rows.map(({ id }) => id);
    const claimRows =
      supplierProfileId && supplierVenueId
        ? await db.query<{ id: string }>(
            `SELECT id FROM venue_claims
              WHERE professional_profile_id = $1 AND venue_id = $2`,
            [supplierProfileId, supplierVenueId],
          )
        : { rows: [] };
    const claimIds = claimRows.rows.map(({ id }) => id);
    const batchRows = adminId
      ? await db.query<{ id: string }>(
          "SELECT id FROM venue_import_batches WHERE admin_user_id = $1 AND file_name = $2",
          [adminId, csvFileName],
        )
      : { rows: [] };
    const batchIds = batchRows.rows.map(({ id }) => id);
    const csvVenueRows = await db.query<{ id: string }>(
      "SELECT id FROM venues WHERE name = $1",
      [csvVenueName],
    );
    const csvVenueIds = csvVenueRows.rows.map(({ id }) => id);
    const venueIds = [
      ...new Set(
        [...csvVenueIds, briefVenueId, supplierVenueId].filter(
          (id): id is string => id !== undefined,
        ),
      ),
    ];
    const hallRows =
      venueIds.length > 0
        ? await db.query<{ id: string }>(
            "SELECT id FROM venue_halls WHERE venue_id = ANY($1::uuid[])",
            [venueIds],
          )
        : { rows: [] };
    const hallIds = hallRows.rows.map(({ id }) => id);

    await db.query(
      `DELETE FROM admin_audit_logs
        WHERE actor_user_id = ANY($1::uuid[])
           OR event_brief_id = ANY($2::uuid[])
           OR venue_claim_id = ANY($3::uuid[])
           OR venue_import_batch_id = ANY($4::uuid[])
           OR venue_id = ANY($5::uuid[])
           OR venue_hall_id = ANY($6::uuid[])`,
      [fixtureUserIds, briefIds, claimIds, batchIds, venueIds, hallIds],
    );
    await db.query(
      `DELETE FROM notifications
        WHERE event_brief_id = ANY($1::uuid[])
           OR venue_claim_id = ANY($2::uuid[])`,
      [briefIds, claimIds],
    );
    await db.query(
      "DELETE FROM event_brief_venues WHERE event_brief_id = ANY($1::uuid[])",
      [briefIds],
    );
    await db.query("DELETE FROM event_briefs WHERE id = ANY($1::uuid[])", [
      briefIds,
    ]);
    await db.query("DELETE FROM venue_claims WHERE id = ANY($1::uuid[])", [
      claimIds,
    ]);
    await db.query(
      "DELETE FROM venue_import_batches WHERE id = ANY($1::uuid[])",
      [batchIds],
    );
    await db.query("DELETE FROM venue_halls WHERE venue_id = ANY($1::uuid[])", [
      venueIds,
    ]);
    await db.query("DELETE FROM venues WHERE id = ANY($1::uuid[])", [venueIds]);

    if (supplierId) {
      await db.query("DELETE FROM provider_applications WHERE user_id = $1", [
        supplierId,
      ]);
      await db.query("DELETE FROM professional_profiles WHERE user_id = $1", [
        supplierId,
      ]);
    }
    if (fixtureUserIds.length > 0) {
      await db.query(
        "DELETE FROM sessions WHERE sess->>'userId' = ANY($1::text[])",
        [fixtureUserIds],
      );
      await db.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [
        fixtureUserIds,
      ]);
    }
  } finally {
    await db.end();
  }
});

test("customer submits an event brief for admin handling without supplier dispatch", async ({
  page,
  browser,
}) => {
  if (!briefVenueId) {
    throw new Error("Event brief venue fixture is missing.");
  }
  await login(page, customerEmail);
  await page.goto(`/event-briefs?venueId=${encodeURIComponent(briefVenueId)}`);

  const editor = page.locator("section.event-brief-editor");
  await editor.getByLabel("Brief title", { exact: true }).fill(briefTitle);
  await editor
    .getByLabel("Event type", { exact: true })
    .fill(`E2E event ${runId}`);
  await editor.getByLabel("City", { exact: true }).fill("Pune");
  await editor.getByLabel("Event date", { exact: true }).fill("2099-12-31");
  await editor
    .getByLabel("Timezone (IANA)", { exact: true })
    .fill("Asia/Kolkata");
  await editor.getByLabel("Delegates or guests", { exact: true }).fill("40");
  const briefVenueCheckbox = editor
    .locator(".event-brief-venue-picker label")
    .filter({ hasText: briefVenueName })
    .getByRole("checkbox");
  await expect(briefVenueCheckbox).toBeVisible();
  await briefVenueCheckbox.check();

  const createResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/event-briefs") &&
      response.request().method() === "POST",
  );
  await editor.getByRole("button", { name: "Submit to Evently" }).click();
  const createResponse = await createResponsePromise;
  expect(createResponse.status()).toBe(201);
  const created = (await createResponse.json()) as {
    data: { eventBrief: { id: string; status: string } };
  };
  const briefId = created.data.eventBrief.id;
  expect(created.data.eventBrief.status).toBe("submitted");
  await expect(
    page.getByText(
      "Brief submitted to Evently. Eligible claimed suppliers can respond; this is not a booking confirmation.",
    ),
  ).toBeVisible();
  const customerCard = page
    .locator(".event-brief-card")
    .filter({ hasText: briefTitle });
  await expect(customerCard).toContainText("submitted");
  await expect(customerCard).toContainText("Submitted to Evently · new");

  const approvedSupplierRows = await db?.query<{ count: string }>(
    `SELECT count(*)::text AS count
       FROM event_brief_venues AS brief_venue
       JOIN venue_claims AS claim ON claim.venue_id = brief_venue.venue_id
      WHERE brief_venue.event_brief_id = $1
        AND claim.status = 'approved'`,
    [briefId],
  );
  expect(Number(approvedSupplierRows?.rows[0]?.count ?? -1)).toBe(0);
  const supplierNotifications = await db?.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM notifications
      WHERE event_brief_id = $1 AND event_brief_venue_id IS NOT NULL`,
    [briefId],
  );
  expect(Number(supplierNotifications?.rows[0]?.count ?? -1)).toBe(0);

  const adminContext = await browser.newContext({ baseURL });
  try {
    const adminPage = await adminContext.newPage();
    await login(adminPage, adminEmail);
    await adminPage.goto("/admin/event-briefs");
    const adminCard = adminPage
      .locator(".event-brief-card")
      .filter({ hasText: briefTitle });
    await expect(adminCard).toContainText("new");
    const statusResponsePromise = adminPage.waitForResponse(
      (response) =>
        response
          .url()
          .endsWith(`/api/v1/admin/event-briefs/${briefId}/status`) &&
        response.request().method() === "POST",
    );
    await adminCard.getByRole("button", { name: "Set in review" }).click();
    const statusResponse = await statusResponsePromise;
    expect(statusResponse.status()).toBe(200);
    await expect(adminCard).toContainText("in review");

    await page.goto("/event-briefs");
    await expect(customerCard).toContainText(
      "Submitted to Evently · in review",
    );
  } finally {
    await adminContext.close();
  }
});

test("approved supplier submits a venue claim that admin approves", async ({
  page,
  browser,
}) => {
  if (!supplierVenueId || !supplierProfileId || !db) {
    throw new Error("Supplier venue-claim fixtures are missing.");
  }
  await login(page, supplierEmail);
  await page.goto(`/supplier?venueId=${encodeURIComponent(supplierVenueId)}`);
  const venueSelect = page
    .locator("label")
    .filter({ hasText: "Published venue" })
    .locator("select");
  await expect(venueSelect).toBeVisible();
  await expect(
    venueSelect.locator("option").filter({ hasText: claimVenueName }),
  ).toHaveCount(1);
  await venueSelect.selectOption({ label: `${claimVenueName} — Pune` });
  await page
    .getByLabel("Your business role", { exact: true })
    .fill("Venue operator");
  const claimResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/venues/${supplierVenueId}/claim`) &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Submit venue claim" }).click();
  const claimResponse = await claimResponsePromise;
  expect(claimResponse.status()).toBe(201);

  const claimResult = await db.query<{ id: string }>(
    `SELECT id FROM venue_claims
      WHERE venue_id = $1 AND professional_profile_id = $2`,
    [supplierVenueId, supplierProfileId],
  );
  const claimId = claimResult.rows[0]?.id;
  if (!claimId) throw new Error("Submitted supplier claim was not persisted.");
  const supplierClaim = page.locator("li").filter({ hasText: claimVenueName });
  await expect(supplierClaim).toContainText("pending");

  const adminContext = await browser.newContext({ baseURL });
  try {
    const adminPage = await adminContext.newPage();
    await login(adminPage, adminEmail);
    await adminPage.goto("/admin/venues");
    const claimQueue = adminPage.getByRole("region", {
      name: "Venue claim review queue",
    });
    const claimCard = claimQueue
      .locator("article.admin-queue-card")
      .filter({ hasText: claimVenueName });
    await expect(claimCard).toContainText("Status: pending");
    await claimCard
      .getByLabel("Review note", { exact: true })
      .fill("E2E approval of the supplier venue claim.");

    const reviewResponsePromise = adminPage.waitForResponse(
      (response) =>
        response
          .url()
          .endsWith(`/api/v1/admin/venue-claims/${claimId}/review`) &&
        response.request().method() === "POST",
    );
    await claimCard.getByRole("button", { name: "Approve claim" }).click();
    const reviewResponse = await reviewResponsePromise;
    expect(reviewResponse.status()).toBe(200);
    const reviewed = (await reviewResponse.json()) as {
      data: { claim: { status: string } };
    };
    expect(reviewed.data.claim.status).toBe("approved");
  } finally {
    await adminContext.close();
  }

  await page.goto("/supplier");
  const approvedClaim = page.locator("li").filter({ hasText: claimVenueName });
  await expect(
    approvedClaim.getByText("approved", { exact: true }),
  ).toBeVisible();
});

test("admin previews, applies, and undoes a 38-column CSV import", async ({
  page,
}) => {
  expect(venueImportCsvHeaders).toHaveLength(38);
  const values = new Map<string, string>([
    ["Hotel Name", csvVenueName],
    ["City", "Pune"],
    ["Locality", "E2E test area"],
    ["Property Category", "Business Hotel"],
    ["Hall / Space", csvHallName],
  ]);
  const csvRow = venueImportCsvHeaders
    .map((header) => `"${(values.get(header) ?? "").replaceAll('"', '""')}"`)
    .join(",");
  const csvText = `${venueImportCsvHeaders.join(",")}\n${csvRow}\n`;

  await login(page, adminEmail);
  await page.goto("/admin/venues");
  const management = page.getByRole("region", {
    name: "Venue and hall master",
  });
  const csvTextField = page.locator('textarea[maxlength="5242880"]');
  await page.getByLabel("CSV file", { exact: true }).setInputFiles({
    name: csvFileName,
    mimeType: "text/csv",
    buffer: Buffer.from(csvText),
  });
  await expect(csvTextField).toHaveValue(csvText);

  const previewResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/admin/csv-import/preview") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Preview CSV import" }).click();
  const previewResponse = await previewResponsePromise;
  expect(previewResponse.status()).toBe(201);
  const previewResult = (await previewResponse.json()) as {
    data: {
      preview: {
        id: string;
        validRowCount: number;
        rowErrorCount: number;
        status: string;
      };
    };
  };
  const batchId = previewResult.data.preview.id;
  expect(previewResult.data.preview.validRowCount).toBe(1);
  expect(previewResult.data.preview.rowErrorCount).toBe(0);
  expect(previewResult.data.preview.status).toBe("previewed");
  await expect(page.getByText(/Valid rows: 1; row errors: 0/)).toBeVisible();
  await expect(
    page.locator("tbody tr").filter({ hasText: csvVenueName }),
  ).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  const applyResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/admin/csv-import/apply") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Confirm import" }).click();
  const applyResponse = await applyResponsePromise;
  expect(applyResponse.status()).toBe(200);
  const applied = (await applyResponse.json()) as {
    data: { batch: { status: string } };
  };
  expect(applied.data.batch.status).toBe("applied");
  await expect(
    page.getByText("CSV import applied.", { exact: true }),
  ).toBeVisible();

  const search = management.getByLabel("Search venues", { exact: true });
  await search.fill(csvVenueName);
  const importedVenue = management
    .locator("article.admin-queue-card")
    .filter({ hasText: csvVenueName });
  await expect(importedVenue).toBeVisible();
  await expect(
    importedVenue.locator("summary").filter({ hasText: csvHallName }),
  ).toBeVisible();
  const importedRows = await db?.query<{
    venue_name: string;
    hall_name: string;
  }>(
    `SELECT v.name AS venue_name, h.name AS hall_name
       FROM venues v
       JOIN venue_halls h ON h.venue_id = v.id
      WHERE v.name = $1 AND h.name = $2`,
    [csvVenueName, csvHallName],
  );
  expect(importedRows?.rows).toHaveLength(1);

  const batchItem = page.locator("li").filter({ hasText: csvFileName });
  await expect(batchItem).toContainText("applied");
  page.once("dialog", (dialog) => dialog.accept());
  const undoResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/admin/csv-import/${batchId}/undo`) &&
      response.request().method() === "POST",
  );
  await batchItem.getByRole("button", { name: "Undo batch" }).click();
  const undoResponse = await undoResponsePromise;
  expect(undoResponse.status()).toBe(200);
  const undone = (await undoResponse.json()) as {
    data: { batch: { status: string } };
  };
  expect(undone.data.batch.status).toBe("undone");
  await expect(
    page.getByText("CSV import batch undone.", { exact: true }),
  ).toBeVisible();

  const remainingRows = await db?.query<{ id: string }>(
    `SELECT v.id
       FROM venues v
       JOIN venue_halls h ON h.venue_id = v.id
      WHERE v.name = $1 AND h.name = $2`,
    [csvVenueName, csvHallName],
  );
  expect(remainingRows?.rows).toHaveLength(0);
});
