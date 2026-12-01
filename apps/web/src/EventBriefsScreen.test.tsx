// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventBriefsScreen } from "./EventBriefsScreen.js";

const venueId = "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447";
const customer = {
  id: "7d984179-9852-45ca-bacb-33a1e21e051c",
  email: "customer@example.test",
  role: "customer" as const,
  createdAt: "2026-10-20T08:00:00.000Z",
};

const venue = {
  id: venueId,
  name: "Harbour Convention Centre",
  city: "Mumbai",
  area: "Bandra",
  category: "business_hotel",
  guestRooms: 180,
  adjacentHotelRooms: null,
  indicativeRateInr: null,
  eventCapacity: { value: 800, status: "indicative", scope: "venue_total" },
  hasBreakoutRooms: true,
  hasOutdoorSpace: false,
  hallCount: 1,
  dataConfidence: "indicative",
  isSample: false,
  photoUrl: null,
  venueSummary: null,
  needsVenueConfirmation: true,
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("customer event briefs", () => {
  it("shows a supplier quotation and response note on the submitted brief", async () => {
    const briefId = "7c6626a4-f667-4dfb-a11b-2caf5f4555b9";
    const brief = {
      id: briefId,
      title: "Partner summit",
      segment: "corporate",
      eventType: "Conference",
      city: "Mumbai",
      eventDate: "2099-03-18",
      timezone: "Asia/Kolkata",
      dateFlexible: false,
      delegateCount: 250,
      guestRoomsNeeded: null,
      roomNights: null,
      budgetInr: null,
      cateringPreference: null,
      avRequirements: null,
      notes: null,
      status: "submitted",
      adminStatus: "new",
      submittedAt: "2099-01-01T00:00:00.000Z",
      withdrawnAt: null,
      createdAt: "2099-01-01T00:00:00.000Z",
      updatedAt: "2099-01-01T00:00:00.000Z",
      venues: [
        {
          venueId,
          sortOrder: 1,
          status: "quoted",
          statusUpdatedAt: "2099-01-01T00:00:00.000Z",
          venue,
          response: {
            amountInr: 125000,
            note: "Room hire and basic setup are included.",
            receivedAt: "2099-01-02T00:00:00.000Z",
          },
        },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/v1/event-briefs?page=1&pageSize=50")
          return response({
            eventBriefs: [brief],
            pagination: { page: 1, pageSize: 50, total: 1 },
          });
        if (url === "/api/v1/venues?page=1&pageSize=50")
          return response({
            items: [venue],
            total: 1,
            page: 1,
            pageSize: 50,
            totalPages: 1,
            stats: { totalVenues: 1, totalCities: 1 },
          });
        throw new Error(`Unexpected request: ${url}`);
      }),
    );

    render(<EventBriefsScreen user={customer} userLoading={false} />);

    expect(await screen.findByText(/₹1,25,000/)).toBeTruthy();
    expect(
      screen.getByText(/Room hire and basic setup are included\./),
    ).toBeTruthy();
  });

  it("returns unauthenticated visitors through the existing login flow", () => {
    window.history.replaceState(
      {},
      "",
      `/event-briefs?venueId=${venueId}&city=Mumbai`,
    );
    render(<EventBriefsScreen user={null} userLoading={false} />);

    expect(
      screen
        .getByRole("link", { name: "Sign in to continue" })
        .getAttribute("href"),
    ).toBe(
      `/login?returnTo=${encodeURIComponent(`/event-briefs?venueId=${venueId}&city=Mumbai`)}`,
    );
  });

  it("submits a validated brief with a retained idempotency key and honest status copy", async () => {
    window.history.replaceState(
      {},
      "",
      `/event-briefs?venueId=${venueId}&city=Mumbai`,
    );
    const submittedPayloads: unknown[] = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/v1/event-briefs?page=1&pageSize=50") {
          return response({
            eventBriefs: [],
            pagination: { page: 1, pageSize: 50, total: 0 },
          });
        }
        if (url === "/api/v1/venues?page=1&pageSize=50") {
          return response({
            items: [venue],
            total: 1,
            page: 1,
            pageSize: 50,
            totalPages: 1,
            stats: { totalVenues: 1, totalCities: 1 },
          });
        }
        if (url === "/api/v1/auth/csrf")
          return response({ csrfToken: "csrf-test" });
        if (url === "/api/v1/event-briefs" && init?.method === "POST") {
          submittedPayloads.push(JSON.parse(String(init.body)) as unknown);
          if (submittedPayloads.length === 1) {
            return new Response(
              JSON.stringify({ error: { message: "Temporary service issue" } }),
              { status: 503, headers: { "Content-Type": "application/json" } },
            );
          }
          return response(
            {
              eventBrief: {
                id: "e1ed178c-e1bb-4d9a-881d-8c6b76d92851",
                title: "Partner summit",
                segment: "corporate",
                eventType: "Conference",
                city: "Mumbai",
                eventDate: "2099-03-18",
                timezone: "Asia/Kolkata",
                dateFlexible: false,
                delegateCount: 250,
                guestRoomsNeeded: null,
                roomNights: null,
                budgetInr: null,
                cateringPreference: null,
                avRequirements: null,
                notes: null,
                status: "submitted",
                adminStatus: "new",
                submittedAt: "2099-01-01T00:00:00.000Z",
                withdrawnAt: null,
                createdAt: "2099-01-01T00:00:00.000Z",
                updatedAt: "2099-01-01T00:00:00.000Z",
                venues: [
                  {
                    venueId,
                    sortOrder: 1,
                    status: "shortlisted",
                    statusUpdatedAt: "2099-01-01T00:00:00.000Z",
                    venue,
                    response: null,
                  },
                ],
              },
              replayed: false,
            },
            201,
          );
        }
        throw new Error(`Unexpected request: ${url}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<EventBriefsScreen user={customer} userLoading={false} />);
    fireEvent.change(screen.getByLabelText("Brief title"), {
      target: { value: "Partner summit" },
    });
    fireEvent.change(screen.getByLabelText("Event type"), {
      target: { value: "Conference" },
    });
    fireEvent.change(screen.getByLabelText("Event date"), {
      target: { value: "2099-03-18" },
    });
    fireEvent.change(screen.getByLabelText("Delegates or guests"), {
      target: { value: "250" },
    });
    expect(
      (
        await screen.findByRole<HTMLInputElement>("checkbox", {
          name: /Harbour Convention Centre/,
        })
      ).checked,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Submit to Evently" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Temporary service issue",
    );
    fireEvent.click(screen.getByRole("button", { name: "Submit to Evently" }));

    expect(
      await screen.findByText(/Eligible claimed suppliers can respond/),
    ).toBeTruthy();
    await waitFor(() => expect(submittedPayloads).toHaveLength(2));
    const payload = submittedPayloads[1];
    expect(submittedPayloads[0]).toEqual(payload);
    expect(payload).toEqual(
      expect.objectContaining({
        idempotencyKey: expect.any(String),
        city: "Mumbai",
        eventDate: "2099-03-18",
        timezone: "Asia/Kolkata",
        delegateCount: 250,
        shortlistedVenueIds: [venueId],
        submitImmediately: true,
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/event-briefs",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "X-CSRF-Token": "csrf-test" }),
      }),
    );
  });

  it("saves a draft and withdraws it through the confirmed API action", async () => {
    const briefId = "e1ed178c-e1bb-4d9a-881d-8c6b76d92851";
    const makeBrief = (status: "draft" | "withdrawn") => ({
      id: briefId,
      title: "Partner summit",
      segment: "corporate",
      eventType: "Conference",
      city: "Mumbai",
      eventDate: "2099-03-18",
      timezone: "Asia/Kolkata",
      dateFlexible: false,
      delegateCount: 250,
      guestRoomsNeeded: null,
      roomNights: null,
      budgetInr: null,
      cateringPreference: null,
      avRequirements: null,
      notes: null,
      status,
      adminStatus: "new",
      submittedAt: null,
      withdrawnAt: status === "withdrawn" ? "2099-01-01T00:00:00.000Z" : null,
      createdAt: "2099-01-01T00:00:00.000Z",
      updatedAt: "2099-01-01T00:00:00.000Z",
      venues: [
        {
          venueId,
          sortOrder: 1,
          status: status === "withdrawn" ? "withdrawn" : "shortlisted",
          statusUpdatedAt: "2099-01-01T00:00:00.000Z",
          venue,
          response: null,
        },
      ],
    });
    let listReads = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/v1/event-briefs?page=1&pageSize=50") {
          listReads += 1;
          return response({
            eventBriefs: listReads > 1 ? [makeBrief("draft")] : [],
            pagination: { page: 1, pageSize: 50, total: listReads > 1 ? 1 : 0 },
          });
        }
        if (url === "/api/v1/venues?page=1&pageSize=50") {
          return response({
            items: [venue],
            total: 1,
            page: 1,
            pageSize: 50,
            totalPages: 1,
            stats: { totalVenues: 1, totalCities: 1 },
          });
        }
        if (url === "/api/v1/auth/csrf")
          return response({ csrfToken: "csrf-test" });
        if (url === "/api/v1/event-briefs" && init?.method === "POST") {
          return response(
            { eventBrief: makeBrief("draft"), replayed: false },
            201,
          );
        }
        if (url === `/api/v1/event-briefs/${briefId}/withdraw`) {
          return response({ eventBrief: makeBrief("withdrawn") });
        }
        throw new Error(`Unexpected request: ${url}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    window.history.replaceState(
      {},
      "",
      `/event-briefs?venueId=${venueId}&city=Mumbai`,
    );

    render(<EventBriefsScreen user={customer} userLoading={false} />);
    fireEvent.change(screen.getByLabelText("Brief title"), {
      target: { value: "Partner summit" },
    });
    fireEvent.change(screen.getByLabelText("Event type"), {
      target: { value: "Conference" },
    });
    fireEvent.change(screen.getByLabelText("Event date"), {
      target: { value: "2099-03-18" },
    });
    expect(
      (
        await screen.findByRole<HTMLInputElement>("checkbox", {
          name: /Harbour Convention Centre/,
        })
      ).checked,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    expect(
      await screen.findByRole("heading", { name: "Partner summit" }),
    ).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw" }));
    expect((await screen.findByRole("status")).textContent).toContain(
      "Event brief withdrawn.",
    );
    expect(window.confirm).toHaveBeenCalledWith(
      "Withdraw this event brief? It will no longer be active in Evently.",
    );
  });
});
