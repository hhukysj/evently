import { describe, expect, it, vi } from "vitest";
import type { PostgresSupplierRepository } from "./repository.js";
import { SupplierService } from "./service.js";

const briefItem = {
  eventBriefId: "488018f7-44ba-4a48-9d7d-fba94932de2a",
  venueId: "a4ae0a3b-3705-4b7d-8e84-317d504b6f4c",
  venueName: "North Hall",
  city: "Pune",
  status: "sent" as const,
  responseAt: null,
  quoteAmountInr: null,
  responseNote: null,
  brief: {
    title: "Annual meeting",
    segment: "corporate" as const,
    eventType: "Conference",
    city: "Pune",
    eventDate: "2027-03-20",
    timezone: "Asia/Kolkata",
    dateFlexible: false,
    expectedGuests: 80,
    guestRoomsNeeded: null,
    roomNights: null,
    budgetInr: null,
    cateringPreference: null,
    avRequirements: null,
  },
};

describe("SupplierService", () => {
  it("validates the bounded supplier brief DTO and pagination", async () => {
    const listBriefs = vi
      .fn()
      .mockResolvedValue({ items: [briefItem], total: 1 });
    const service = new SupplierService({
      listBriefs,
    } as unknown as PostgresSupplierRepository);

    await expect(
      service.listBriefs("professional-id", { page: 1, pageSize: 10 }),
    ).resolves.toEqual({
      items: [briefItem],
      pagination: { page: 1, pageSize: 10, total: 1 },
    });
    expect(listBriefs).toHaveBeenCalledWith("professional-id", {
      page: 1,
      pageSize: 10,
    });
  });

  it("rejects repository results that contain private customer fields", async () => {
    const listBriefs = vi.fn().mockResolvedValue({
      items: [{ ...briefItem, customerEmail: "private@example.test" }],
      total: 1,
    });
    const service = new SupplierService({
      listBriefs,
    } as unknown as PostgresSupplierRepository);

    await expect(
      service.listBriefs("professional-id", { page: 1, pageSize: 10 }),
    ).rejects.toThrow();
  });
});
