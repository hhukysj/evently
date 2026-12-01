import { describe, expect, it } from "vitest";
import {
  canTransitionEventBriefAdminStatus,
  canTransitionEventBriefStatus,
  eventBriefCreateInputSchema,
  eventBriefListQuerySchema,
  eventBriefUpdateInputSchema,
} from "./event-briefs.js";

const firstVenue = "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447";
const secondVenue = "3c4bd405-e4f2-44d9-999c-b6651fb106f3";

const validBrief = {
  idempotencyKey: "d324fa9c-5232-4b04-9dbb-66701158c476",
  title: "Annual partner summit",
  segment: "corporate" as const,
  eventType: "Conference",
  city: "Mumbai",
  eventDate: "2027-03-18",
  timezone: "Asia/Kolkata",
  dateFlexible: false,
  delegateCount: 250,
  guestRoomsNeeded: 60,
  roomNights: 2,
  budgetInr: 2_500_000,
  cateringPreference: "Vegetarian options",
  avRequirements: "Projector and two microphones",
  notes: "Please share a quotation.",
  shortlistedVenueIds: [firstVenue, secondVenue],
  submitImmediately: false,
};

describe("event brief contracts", () => {
  it("validates event details and supports a bounded three-venue shortlist", () => {
    const parsed = eventBriefCreateInputSchema.parse({
      ...validBrief,
      shortlistedVenueIds: [
        firstVenue,
        secondVenue,
        "f0a417ed-92da-4ee2-950e-1e261f165474",
      ],
    });
    expect(parsed.dateFlexible).toBe(false);
    expect(parsed.shortlistedVenueIds).toHaveLength(3);
  });

  it("rejects invalid dates, fixed-offset timezones, and out-of-range shortlist data", () => {
    expect(
      eventBriefCreateInputSchema.safeParse({
        ...validBrief,
        eventDate: "2027-02-30",
      }).success,
    ).toBe(false);
    expect(
      eventBriefCreateInputSchema.safeParse({
        ...validBrief,
        timezone: "+05:30",
      }).success,
    ).toBe(false);
    expect(
      eventBriefCreateInputSchema.safeParse({
        ...validBrief,
        shortlistedVenueIds: Array.from(
          { length: 4 },
          (_, index) =>
            `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
        ),
      }).success,
    ).toBe(false);
    const updateInput = Object.fromEntries(
      Object.entries(validBrief).filter(
        ([key]) => key !== "idempotencyKey" && key !== "submitImmediately",
      ),
    );
    expect(eventBriefUpdateInputSchema.safeParse(updateInput).success).toBe(
      true,
    );
  });

  it("rejects duplicate venue IDs and invalid budget or guest bounds", () => {
    expect(
      eventBriefCreateInputSchema.safeParse({
        ...validBrief,
        shortlistedVenueIds: [firstVenue, firstVenue],
      }).success,
    ).toBe(false);
    expect(
      eventBriefCreateInputSchema.safeParse({
        ...validBrief,
        budgetInr: -1,
      }).success,
    ).toBe(false);
    expect(
      eventBriefCreateInputSchema.safeParse({
        ...validBrief,
        delegateCount: 0,
      }).success,
    ).toBe(false);
  });

  it("validates bounded pagination and permits only supported status transitions", () => {
    expect(eventBriefListQuerySchema.parse({ page: "2" })).toEqual({
      page: 2,
      pageSize: 20,
    });
    expect(
      eventBriefListQuerySchema.safeParse({ pageSize: "100" }).success,
    ).toBe(false);
    expect(canTransitionEventBriefStatus("draft", "submitted")).toBe(true);
    expect(canTransitionEventBriefStatus("draft", "withdrawn")).toBe(true);
    expect(canTransitionEventBriefStatus("submitted", "withdrawn")).toBe(true);
    expect(canTransitionEventBriefStatus("withdrawn", "submitted")).toBe(false);
    expect(canTransitionEventBriefStatus("submitted", "draft")).toBe(false);
    expect(canTransitionEventBriefAdminStatus("new", "in_review")).toBe(true);
    expect(canTransitionEventBriefAdminStatus("new", "closed")).toBe(true);
    expect(canTransitionEventBriefAdminStatus("in_review", "closed")).toBe(
      true,
    );
    expect(canTransitionEventBriefAdminStatus("in_review", "new")).toBe(false);
    expect(canTransitionEventBriefAdminStatus("closed", "in_review")).toBe(
      false,
    );
  });
});
