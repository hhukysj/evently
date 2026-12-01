import { randomBytes, randomUUID } from "node:crypto";
import argon2 from "argon2";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { verifyIntegrationDatabase } from "../apps/api/src/testing/integration-database.js";

const databaseUrl = process.env.EVENTLY_E2E_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("EVENTLY_E2E_DATABASE_URL is required.");
}

const baseURL = "http://127.0.0.1:5174";
const runId = randomUUID();
const emailPrefix = `e2e-venue-admin-${runId}`;
const fixturePassword = randomBytes(24).toString("base64url");
const adminEmail = `${emailPrefix}-admin@example.test`;
const customerEmail = `${emailPrefix}-customer@example.test`;
const venueName = `E2E Venue ${runId}`;
const hallName = `E2E Hall ${runId}`;
const updatedVenueName = `Updated E2E Venue ${runId}`;
const updatedHallName = `Updated E2E Hall ${runId}`;
let db: Pool | undefined;
let adminId: string | undefined;
let customerId: string | undefined;
let safeDatabaseConfirmed = false;

test.describe.configure({ mode: "serial" });

async function login(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(`You are signed in as ${email}.`)).toBeVisible();
}

test.beforeAll(async () => {
  db = new Pool({ connectionString: databaseUrl });
  await verifyIntegrationDatabase(databaseUrl, db);
  safeDatabaseConfirmed = true;

  const passwordHash = await argon2.hash(fixturePassword);
  const admin = await db.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, role, email_verified_at)
     VALUES ($1, $2, 'admin', now())
     RETURNING id`,
    [adminEmail, passwordHash],
  );
  adminId = admin.rows[0]?.id;
  const customer = await db.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, role, email_verified_at)
     VALUES ($1, $2, 'customer', now())
     RETURNING id`,
    [customerEmail, passwordHash],
  );
  customerId = customer.rows[0]?.id;
  if (!adminId || !customerId) {
    throw new Error("Could not create venue-admin E2E user fixtures.");
  }
});

test.afterAll(async () => {
  if (!db) return;
  try {
    if (safeDatabaseConfirmed) {
      const fixtureVenues = await db.query<{ id: string }>(
        "SELECT id FROM venues WHERE name = ANY($1::text[])",
        [[venueName, updatedVenueName]],
      );
      const venueIds = fixtureVenues.rows.map(({ id }) => id);
      if (venueIds.length > 0) {
        await db.query(
          "DELETE FROM admin_audit_logs WHERE venue_id = ANY($1::uuid[])",
          [venueIds],
        );
        await db.query(
          "DELETE FROM venue_halls WHERE venue_id = ANY($1::uuid[])",
          [venueIds],
        );
        await db.query("DELETE FROM venues WHERE id = ANY($1::uuid[])", [
          venueIds,
        ]);
      }
      const fixtureUserIds = [adminId, customerId].filter(
        (id): id is string => id !== undefined,
      );
      if (fixtureUserIds.length > 0) {
        await db.query(
          "DELETE FROM sessions WHERE sess->>'userId' = ANY($1::text[])",
          [fixtureUserIds],
        );
        await db.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [
          fixtureUserIds,
        ]);
      }
    }
  } finally {
    await db.end();
  }
});

test("admin creates, edits, archives, and restores a venue hall; non-admin access is denied", async ({
  page,
  browser,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await login(page, adminEmail);
  await page.goto("/admin/venues");
  await expect(
    page.getByRole("heading", { name: "Venue governance" }),
  ).toBeVisible();

  const management = page.getByRole("region", {
    name: "Venue and hall master",
  });
  const venueForm = management.locator("form.admin-venue-editor");
  await venueForm.getByLabel("Venue name", { exact: true }).fill(venueName);
  await venueForm.getByLabel("City", { exact: true }).fill("Pune");
  await venueForm.getByLabel("Area", { exact: true }).fill("E2E test area");
  const createVenueResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/admin/venues") &&
      response.request().method() === "POST",
  );
  await venueForm
    .getByRole("button", { name: "Save venue", exact: true })
    .click();
  const venueResponse = await createVenueResponse;
  expect(venueResponse.status()).toBe(201);
  const createdVenue = (await venueResponse.json()) as {
    data: { venue: { id: string } };
  };
  const venueId = createdVenue.data.venue.id;
  const venueCard = management
    .locator("article.admin-queue-card")
    .filter({ hasText: venueName });
  await expect(venueCard).toBeVisible();

  await venueCard.getByRole("button", { name: "Edit venue" }).click();
  await venueForm
    .getByLabel("Venue name", { exact: true })
    .fill(updatedVenueName);
  const updateVenueResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/admin/venues/${venueId}`) &&
      response.request().method() === "PATCH",
  );
  await venueForm
    .getByRole("button", { name: "Save venue", exact: true })
    .click();
  expect((await updateVenueResponse).status()).toBe(200);
  const updatedVenueCard = management
    .locator("article.admin-queue-card")
    .filter({ hasText: updatedVenueName });
  await expect(updatedVenueCard).toBeVisible();

  const newHallEditor = updatedVenueCard
    .locator("details")
    .filter({ hasText: "Add a hall" });
  await newHallEditor.locator("summary").click();
  await newHallEditor.getByLabel("Hall name", { exact: true }).fill(hallName);
  const createHallResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/admin/venues/${venueId}/halls`) &&
      response.request().method() === "POST",
  );
  await newHallEditor.getByRole("button", { name: "Add hall" }).click();
  const hallResponse = await createHallResponse;
  expect(hallResponse.status()).toBe(201);
  const createdHall = (await hallResponse.json()) as {
    data: { hall: { id: string; hallKey: string } };
  };
  const hallId = createdHall.data.hall.id;
  const hallKey = createdHall.data.hall.hallKey;

  const hallEditor = updatedVenueCard
    .locator("details")
    .filter({ hasText: hallName });
  await hallEditor.locator("summary").click();
  await hallEditor
    .getByLabel("Hall name", { exact: true })
    .fill(updatedHallName);
  const updateHallResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/admin/halls/${hallId}`) &&
      response.request().method() === "PATCH",
  );
  await hallEditor.getByRole("button", { name: "Save hall changes" }).click();
  expect((await updateHallResponse).status()).toBe(200);

  const updatedHallEditor = updatedVenueCard
    .locator("details")
    .filter({ hasText: updatedHallName });
  await updatedHallEditor.locator("summary").click();
  page.once("dialog", (dialog) => dialog.accept());
  const archiveHallResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/admin/halls/${hallId}`) &&
      response.request().method() === "DELETE",
  );
  await updatedHallEditor
    .getByRole("button", { name: `Archive hall ${hallKey}` })
    .click();
  expect((await archiveHallResponse).status()).toBe(200);
  await expect(
    updatedVenueCard.getByText(`${hallKey} · ${updatedHallName} · Archived`),
  ).toBeVisible();
  const publicHallResponse = await page.request.get(
    `${baseURL}/api/v1/halls?q=${encodeURIComponent(updatedHallName)}`,
  );
  expect(publicHallResponse.status()).toBe(200);
  const publicHallList = (await publicHallResponse.json()) as {
    data: { items: Array<{ id: string }> };
  };
  expect(publicHallList.data.items.some(({ id }) => id === hallId)).toBe(false);

  const archivedRow = await db?.query<{ archived_at: Date | null }>(
    "SELECT archived_at FROM venue_halls WHERE id = $1",
    [hallId],
  );
  expect(archivedRow?.rows[0]?.archived_at).toBeTruthy();
  const archiveAudit = await db?.query<{ action: string }>(
    `SELECT action FROM admin_audit_logs
      WHERE venue_hall_id = $1 AND actor_user_id = $2`,
    [hallId, adminId],
  );
  expect(archiveAudit?.rows.map(({ action }) => action)).toContain(
    "delete_venue_hall",
  );

  const restoreHallResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/admin/halls/${hallId}/restore`) &&
      response.request().method() === "POST",
  );
  await updatedVenueCard
    .getByRole("button", { name: `Restore hall ${hallKey}` })
    .click();
  expect((await restoreHallResponse).status()).toBe(200);
  await expect(
    updatedVenueCard.locator("details").filter({ hasText: updatedHallName }),
  ).toBeVisible();
  const restoreAudit = await db?.query<{ action: string }>(
    `SELECT action FROM admin_audit_logs
      WHERE venue_hall_id = $1 AND actor_user_id = $2`,
    [hallId, adminId],
  );
  expect(restoreAudit?.rows.map(({ action }) => action)).toContain(
    "restore_venue_hall",
  );

  const customerContext = await browser.newContext({ baseURL });
  try {
    const customerPage = await customerContext.newPage();
    customerPage.on("pageerror", (error) => pageErrors.push(error.message));
    await login(customerPage, customerEmail);
    await customerPage.goto("/admin/venues");
    await expect(
      customerPage.getByRole("heading", { name: "Admin access required" }),
    ).toBeVisible();
    const deniedResponse = await customerPage.request.get(
      `${baseURL}/api/v1/admin/venues`,
    );
    expect(deniedResponse.status()).toBe(403);
  } finally {
    await customerContext.close();
  }

  expect(pageErrors).toEqual([]);
});
