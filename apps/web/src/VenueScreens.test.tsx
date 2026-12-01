// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HallFinderScreen,
  VenueCompareScreen,
  VenueDetailScreen,
  VenueDiscoveryScreen,
} from "./VenueScreens.js";

const venueId = "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447";
const secondVenueId = "1d86fbde-a871-4d59-bf6b-9e4caee2b7a5";

function card(id = venueId) {
  return {
    id,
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
    venueSummary: "Published venue summary.",
    needsVenueConfirmation: true,
  };
}

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockFetch(handler: (url: string) => Response) {
  const fetchMock = vi.fn((input: RequestInfo | URL) =>
    Promise.resolve(handler(String(input))),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("VenueIQ public screens", () => {
  it("loads API-backed venue discovery with URL filters and bounded pagination", async () => {
    window.history.replaceState({}, "", "/venues?city=Mumbai&maxRate=250000");
    const fetchMock = mockFetch((url) => {
      if (url.startsWith("/api/v1/venues/cities")) {
        return response({ cities: [{ city: "Mumbai", venueCount: 2 }] });
      }
      if (url.startsWith("/api/v1/venues?")) {
        return response({
          items: [card()],
          total: 16,
          page: 1,
          pageSize: 15,
          totalPages: 2,
          stats: { totalVenues: 16, totalCities: 1 },
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    render(<VenueDiscoveryScreen />);

    expect(
      await screen.findByRole("heading", { name: "Harbour Convention Centre" }),
    ).toBeTruthy();
    expect(screen.getByText("Rate on request")).toBeTruthy();
    expect(screen.getByText("Showing 1–15 of 16 properties")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/venues?city=Mumbai&maxRate=250000",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(
      screen
        .getByRole("link", { name: "Harbour Convention Centre" })
        .getAttribute("href"),
    ).toBe(`/venues/${venueId}`);
  });

  it("shows detail hall data and supports a dimension unit toggle", async () => {
    window.history.replaceState({}, "", `/venues/${venueId}`);
    mockFetch((url) => {
      if (url === `/api/v1/venues/${venueId}`) {
        return response({
          venue: {
            ...card(),
            halls: [
              {
                id: secondVenueId,
                hallKey: "H1-001",
                name: "Harbour Hall",
                level: "First floor",
                dimensions: {
                  lengthFt: 33,
                  widthFt: 20,
                  heightFt: null,
                  areaSqFt: 660,
                },
                capacities: {
                  theatre: 250,
                  classroom: null,
                  banquet: 180,
                  ushape: null,
                  boardroom: null,
                  conference: null,
                  cluster: null,
                  reception: null,
                },
                divisibilityNote: null,
                spaceType: "hall",
                hasPublishedCapacity: true,
                needsVenueConfirmation: true,
                photoUrl: null,
              },
            ],
          },
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    render(<VenueDetailScreen venueId={venueId} />);

    expect(
      await screen.findByRole("heading", { name: "Harbour Convention Centre" }),
    ).toBeTruthy();
    expect(screen.getByText(/33 ft × 20 ft/)).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Show dimensions in metres" }),
    );
    expect(await screen.findByText(/10\.1 m × 6\.1 m/)).toBeTruthy();
  });

  it("loads cross-venue hall search results from the public API", async () => {
    window.history.replaceState({}, "", "/halls?minTheatre=200");
    const fetchMock = mockFetch((url) => {
      if (url === "/api/v1/halls?minTheatre=200") {
        return response({
          items: [
            {
              id: secondVenueId,
              hallKey: "H1-001",
              name: "Harbour Hall",
              level: null,
              dimensions: {
                lengthFt: null,
                widthFt: null,
                heightFt: null,
                areaSqFt: null,
              },
              capacities: {
                theatre: 250,
                classroom: null,
                banquet: null,
                ushape: null,
                boardroom: null,
                conference: null,
                cluster: null,
                reception: null,
              },
              divisibilityNote: null,
              spaceType: "hall",
              hasPublishedCapacity: true,
              needsVenueConfirmation: true,
              photoUrl: null,
              venue: {
                id: venueId,
                name: "Harbour Convention Centre",
                city: "Mumbai",
              },
            },
          ],
          total: 1,
          page: 1,
          pageSize: 6,
          totalPages: 1,
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    render(<HallFinderScreen />);
    expect(
      await screen.findByRole("heading", { name: "Harbour Hall" }),
    ).toBeTruthy();
    expect(screen.getByText("1 halls match these filters.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("compares selected venues and rejects malformed public response shapes", async () => {
    window.history.replaceState(
      {},
      "",
      `/compare?ids=${venueId},${secondVenueId}`,
    );
    mockFetch((url) => {
      if (url.startsWith("/api/v1/venues/compare?")) {
        return response({
          items: [
            { ...card(), halls: [] },
            { ...card(secondVenueId), name: "Garden Hotel", halls: [] },
          ],
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const { unmount } = render(<VenueCompareScreen />);
    expect(
      await screen.findByRole("heading", { name: "Garden Hotel" }),
    ).toBeTruthy();
    expect(screen.getByText("Side by side")).toBeTruthy();

    unmount();
    window.history.replaceState({}, "", `/venues/${venueId}`);
    mockFetch((url) =>
      url === `/api/v1/venues/${venueId}`
        ? response({ venue: { ...card(), sourceStatusLabel: "internal" } })
        : response({}),
    );
    render(<VenueDetailScreen venueId={venueId} />);
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("explains comparison limits without sending an invalid request", () => {
    const fourthId = "8f7f972e-0e22-43e6-ae19-5ce94b44bc43";
    window.history.replaceState(
      {},
      "",
      `/compare?ids=${venueId},${secondVenueId},8c49588f-9db5-432b-9f7d-258b8b533c75,${fourthId}`,
    );
    const fetchMock = mockFetch(() => {
      throw new Error("Invalid compare input should not make a request");
    });
    render(<VenueCompareScreen />);
    expect(screen.getByRole("alert").textContent).toContain("up to three");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
