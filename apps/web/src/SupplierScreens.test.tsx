// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  PublicVenueListResponse,
  SupplierProfilePreview,
} from "@evently/shared";
import type { CurrentUser } from "./auth-api.js";
import {
  PublicSupplierProfileScreen,
  SupplierDirectoryScreen,
  SupplierPortalScreen,
} from "./SupplierScreens.js";

const professional: CurrentUser = {
  id: "b5c52f75-5cc3-40e7-b28b-ff7399bb3b19",
  email: "supplier@example.test",
  role: "professional",
  createdAt: "2026-10-20T08:00:00.000Z",
};

const profilePreview = {
  profile: {
    displayName: "North Hall Events",
    slug: "north-hall-events",
    headline: "Event spaces and planning",
    bio: "A local event supplier profile.",
    city: "Pune",
    region: "Maharashtra",
    country: "India",
    status: "draft" as const,
    isSample: false,
    gallery: [],
    promotions: [],
  },
  listings: [
    {
      id: "6c86ba3d-0bf8-4bea-8ee0-0489094f248b",
      title: "Hall coordination",
      description: "Coordination support for community and corporate events.",
      city: "Pune",
      region: "Maharashtra",
      visibility: "standard" as const,
      publicationStatus: "published" as const,
      pricingMethod: "quote_only" as const,
      priceAmountPaise: null,
      currency: "INR" as const,
      isSample: false,
    },
  ],
};

const venueId = "a4ae0a3b-3705-4b7d-8e84-317d504b6f4c";
const briefId = "488018f7-44ba-4a48-9d7d-fba94932de2a";

function jsonResponse(
  data: unknown,
  status = 200,
  headers?: HeadersInit,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function venueListResponse(
  items: PublicVenueListResponse["items"],
  page = 1,
  totalPages = 1,
) {
  const total = totalPages > 1 ? 51 : items.length;
  return jsonResponse({
    data: {
      items,
      total,
      page,
      pageSize: 50,
      totalPages,
      stats: { totalVenues: total, totalCities: items.length },
    },
  });
}

function venueCard(
  id: string,
  name: string,
  city: string,
): PublicVenueListResponse["items"][number] {
  return {
    id,
    name,
    city,
    area: "Central",
    category: "business_hotel",
    guestRooms: null,
    adjacentHotelRooms: null,
    indicativeRateInr: null,
    eventCapacity: {
      value: 500,
      status: "indicative",
      scope: "venue_total",
    },
    hasBreakoutRooms: null,
    hasOutdoorSpace: false,
    hallCount: 0,
    dataConfidence: "indicative",
    isSample: false,
    photoUrl: null,
    venueSummary: null,
    needsVenueConfirmation: true,
  };
}

function mockFetch(
  handler: (path: string, init?: RequestInit, url?: URL) => Response,
) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), window.location.origin);
    return Promise.resolve(handler(url.pathname, init, url));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("supplier portal and public supplier screens", () => {
  it("submits a venue claim and displays the server-confirmed claim status", async () => {
    let claimSubmitted = false;
    const fetchMock = mockFetch((path, init) => {
      if (path === "/api/v1/providers/me/venues") {
        return jsonResponse({
          data: {
            venues: claimSubmitted
              ? [
                  {
                    id: "5bb22764-aa20-4b7e-b5c4-ecfa54e6cb40",
                    venueId,
                    venueName: "North Hall",
                    city: "Pune",
                    status: "pending",
                    businessRole: "Venue manager",
                    createdAt: "2026-11-01T10:00:00.000Z",
                    reviewedAt: null,
                  },
                ]
              : [],
          },
        });
      }
      if (path === "/api/v1/providers/me/event-briefs")
        return jsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0 } },
        });
      if (path === "/api/v1/providers/me/preview")
        return jsonResponse({ data: { preview: profilePreview } });
      if (path === "/api/v1/venues")
        return venueListResponse([venueCard(venueId, "North Hall", "Pune")]);
      if (path === "/api/v1/auth/csrf")
        return jsonResponse({ data: { csrfToken: "csrf-test" } });
      if (
        path === `/api/v1/venues/${venueId}/claim` &&
        init?.method === "POST"
      ) {
        expect(JSON.parse(String(init.body))).toEqual({
          businessRole: "Venue manager",
        });
        claimSubmitted = true;
        return jsonResponse({ data: { claim: {} } }, 201);
      }
      throw new Error(`Unexpected request to ${path}`);
    });

    render(<SupplierPortalScreen user={professional} />);
    await screen.findByRole("option", { name: "North Hall — Pune" });
    fireEvent.change(screen.getByLabelText("Published venue"), {
      target: { value: venueId },
    });
    fireEvent.change(screen.getByLabelText("Your business role"), {
      target: { value: "Venue manager" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit venue claim" }));

    expect(await screen.findByText(/Claim request submitted/)).toBeTruthy();
    expect(await screen.findByText("pending")).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith(`/venues/${venueId}/claim`) &&
          init?.method === "POST",
      ),
    ).toBe(true);
  });

  it("searches and paginates the complete venue catalog for claims", async () => {
    const secondVenueId = "9a920497-f2ba-428c-82c8-b5d1372aedca";
    const fetchMock = mockFetch((_path, _init, url) => {
      if (url?.pathname === "/api/v1/venues") {
        return url.searchParams.get("page") === "2"
          ? venueListResponse(
              [venueCard(secondVenueId, "South Hall", "Chennai")],
              2,
              2,
            )
          : venueListResponse(
              [venueCard(venueId, "North Hall", "Pune")],
              1,
              2,
            );
      }
      if (url?.pathname === "/api/v1/providers/me/venues")
        return jsonResponse({ data: { venues: [] } });
      if (url?.pathname === "/api/v1/providers/me/event-briefs")
        return jsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0 } },
        });
      if (url?.pathname === "/api/v1/providers/me/preview")
        return jsonResponse({ data: { preview: profilePreview } });
      throw new Error(`Unexpected request to ${url?.pathname}`);
    });

    render(<SupplierPortalScreen user={professional} />);
    await screen.findByRole("option", { name: "North Hall — Pune" });
    expect(screen.getByText("Page 1 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next venues" }));
    await screen.findByRole("option", { name: "South Hall — Chennai" });
    expect(
      fetchMock.mock.calls.some(
        ([input]) =>
          new URL(String(input), window.location.origin).searchParams.get(
            "page",
          ) === "2",
      ),
    ).toBe(true);
  });

  it("preserves a venue selected from its detail-page claim link", async () => {
    const linkedVenueId = "9a920497-f2ba-428c-82c8-b5d1372aedca";
    const linkedVenue = {
      id: linkedVenueId,
      name: "South Hall",
      city: "Chennai",
      area: "Central",
      category: "business_hotel",
      guestRooms: null,
      adjacentHotelRooms: null,
      indicativeRateInr: null,
      eventCapacity: {
        value: 500,
        status: "indicative",
        scope: "venue_total",
      },
      hasBreakoutRooms: null,
      hasOutdoorSpace: false,
      hallCount: 0,
      dataConfidence: "indicative",
      isSample: false,
      photoUrl: null,
      venueSummary: null,
      needsVenueConfirmation: true,
      halls: [],
    };
    const fetchMock = mockFetch((path) => {
      if (path === "/api/v1/venues")
        return venueListResponse(
          [venueCard(venueId, "North Hall", "Pune")],
          1,
          2,
        );
      if (path === `/api/v1/venues/${linkedVenueId}`)
        return jsonResponse({ data: { venue: linkedVenue } });
      if (path === "/api/v1/providers/me/venues")
        return jsonResponse({ data: { venues: [] } });
      if (path === "/api/v1/providers/me/event-briefs")
        return jsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0 } },
        });
      if (path === "/api/v1/providers/me/preview")
        return jsonResponse({ data: { preview: profilePreview } });
      throw new Error(`Unexpected request to ${path}`);
    });
    window.history.replaceState({}, "", `/supplier?venueId=${linkedVenueId}`);

    render(<SupplierPortalScreen user={professional} />);
    const option = await screen.findByRole("option", {
      name: "South Hall — Chennai",
    });
    expect(
      (screen.getByLabelText("Published venue") as HTMLSelectElement).value,
    ).toBe(linkedVenueId);
    expect(option).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).endsWith(`/venues/${linkedVenueId}`),
      ),
    ).toBe(true);
  });

  it("sends quote responses to the API and refreshes the brief inbox", async () => {
    let quoted = false;
    const fetchMock = mockFetch((path, init) => {
      if (path === "/api/v1/providers/me/venues")
        return jsonResponse({ data: { venues: [] } });
      if (path === "/api/v1/providers/me/event-briefs")
        return jsonResponse({
          data: {
            items: quoted
              ? []
              : [
                  {
                    eventBriefId: briefId,
                    venueId,
                    venueName: "North Hall",
                    city: "Pune",
                    status: "sent",
                    responseAt: null,
                    quoteAmountInr: null,
                    responseNote: null,
                    brief: {
                      title: "Annual meeting",
                      segment: "corporate",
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
                  },
                ],
            pagination: { page: 1, pageSize: 20, total: quoted ? 0 : 1 },
          },
        });
      if (path === "/api/v1/providers/me/preview")
        return jsonResponse({ data: { preview: profilePreview } });
      if (path === "/api/v1/venues") return venueListResponse([]);
      if (path === "/api/v1/auth/csrf")
        return jsonResponse({ data: { csrfToken: "csrf-test" } });
      if (
        path ===
          `/api/v1/providers/me/event-briefs/${briefId}/venues/${venueId}/respond` &&
        init?.method === "POST"
      ) {
        expect(JSON.parse(String(init.body))).toEqual({
          status: "quoted",
          quoteAmountInr: 125000,
          responseNote: "Room hire and basic setup are included.",
        });
        quoted = true;
        return jsonResponse({ data: { status: "quoted" } });
      }
      throw new Error(`Unexpected request to ${path}`);
    });

    render(<SupplierPortalScreen user={professional} />);
    await screen.findByRole("heading", { name: "Annual meeting" });
    fireEvent.change(screen.getByLabelText("Quotation amount in INR"), {
      target: { value: "125000" },
    });
    fireEvent.change(screen.getByLabelText("Response note"), {
      target: { value: "Room hire and basic setup are included." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send quotation" }));

    expect(
      await screen.findByText("Quotation sent to the planner."),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        screen.getByText(
          "No submitted briefs are available for your approved venue claims.",
        ),
      ).toBeTruthy(),
    );
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith(`/respond`) && init?.method === "POST",
      ),
    ).toBe(true);
  });

  it("saves gallery and promotion content, supports reduced visibility, and opens the planner preview", async () => {
    let currentPreview: SupplierProfilePreview = profilePreview;
    const fetchMock = mockFetch((path, init) => {
      if (path === "/api/v1/providers/me/venues")
        return jsonResponse({ data: { venues: [] } });
      if (path === "/api/v1/providers/me/event-briefs")
        return jsonResponse({
          data: { items: [], pagination: { page: 1, pageSize: 20, total: 0 } },
        });
      if (path === "/api/v1/providers/me/preview")
        return jsonResponse({ data: { preview: currentPreview } });
      if (path === "/api/v1/venues") return venueListResponse([]);
      if (path === "/api/v1/auth/csrf")
        return jsonResponse({ data: { csrfToken: "csrf-test" } });
      if (path === "/api/v1/providers/me/profile" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as {
          supplierGallery: SupplierProfilePreview["profile"]["gallery"];
          supplierPromotions: SupplierProfilePreview["profile"]["promotions"];
        };
        expect(body.supplierGallery[0]?.imageUrl).toBe(
          "https://images.example.test/hall.jpg",
        );
        expect(body.supplierPromotions[0]?.label).toBe(
          "Indicative offer — confirm directly with supplier",
        );
        currentPreview = {
          ...currentPreview,
          profile: {
            ...currentPreview.profile,
            gallery: body.supplierGallery,
            promotions: body.supplierPromotions,
          },
        };
        return jsonResponse({ data: { updated: true } });
      }
      if (
        path ===
          `/api/v1/professional/service-listings/${profilePreview.listings[0]?.id}` &&
        init?.method === undefined
      )
        return jsonResponse(
          { data: { listing: { publicationStatus: "published" } } },
          200,
          { ETag: '"listing-v1"' },
        );
      if (
        path ===
          `/api/v1/professional/service-listings/${profilePreview.listings[0]?.id}` &&
        init?.method === "PATCH"
      ) {
        expect(JSON.parse(String(init.body))).toEqual({
          visibility: "reduced",
        });
        expect(new Headers(init.headers).get("If-Match")).toBe('"listing-v1"');
        return jsonResponse({ data: { updated: true } }, 200, {
          ETag: '"listing-v2"',
        });
      }
      throw new Error(`Unexpected request to ${path}`);
    });

    render(<SupplierPortalScreen user={professional} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Add gallery image" }),
    );
    fireEvent.change(screen.getByLabelText("Image URL"), {
      target: { value: "https://images.example.test/hall.jpg" },
    });
    fireEvent.change(screen.getByLabelText("Alt text"), {
      target: { value: "North Hall interior" },
    });
    fireEvent.change(screen.getByLabelText("Caption"), {
      target: { value: "Main hall" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add offer" }));
    fireEvent.change(screen.getByLabelText("Offer title"), {
      target: { value: "Corporate day package" },
    });
    fireEvent.change(screen.getByLabelText("Summary"), {
      target: { value: "A flexible package for corporate gatherings." },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save gallery and offers" }),
    );
    expect(
      await screen.findByText("Supplier gallery and promotions saved."),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Reduce discovery visibility" }),
    );
    expect(
      await screen.findByText("Listing visibility set to reduced."),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Preview planner view" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Planner preview" }),
    ).toBeTruthy();
    const galleryImage = screen.getByRole("img", {
      name: "North Hall interior",
    });
    expect(galleryImage).toBeTruthy();
    fireEvent.error(galleryImage);
    expect(
      screen.getByRole("img", {
        name: "Image unavailable: North Hall interior",
      }),
    ).toBeTruthy();
    expect(
      screen.getAllByText("Indicative offer — confirm directly with supplier"),
    ).toHaveLength(2);
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/profile") && init?.method === "PATCH",
      ),
    ).toBe(true);
  });

  it("shows only the published public supplier directory and detail response", async () => {
    const publishedPreview: SupplierProfilePreview = {
      ...profilePreview,
      profile: { ...profilePreview.profile, status: "published" },
    };
    mockFetch((path) => {
      if (path === "/api/v1/suppliers")
        return jsonResponse({
          data: {
            items: [publishedPreview],
            pagination: { page: 1, pageSize: 30, total: 1 },
          },
        });
      if (path === "/api/v1/suppliers/north-hall-events")
        return jsonResponse({ data: { profile: publishedPreview } });
      throw new Error(`Unexpected request to ${path}`);
    });
    render(<SupplierDirectoryScreen />);
    fireEvent.click(
      await screen.findByRole("link", { name: "North Hall Events" }),
    );
    window.history.replaceState({}, "", "/suppliers/north-hall-events");
    cleanup();
    render(<PublicSupplierProfileScreen slug="north-hall-events" />);
    expect(
      await screen.findByRole("heading", { name: "North Hall Events" }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Hall coordination" })
        .getAttribute("href"),
    ).toBe(`/services/${profilePreview.listings[0]?.id}`);
  });
});
