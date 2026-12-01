// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CostEstimatorScreen,
  GroupTravelScreen,
} from "./VenuePlanningScreens.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("VenueIQ planning screens and share modal", () => {
  it("prefills an event estimate from a validated URL and displays itemized output", () => {
    window.history.replaceState(
      {},
      "",
      "/tools/cost-estimator?city=Jaipur&guests=250&days=2&segment=social&venueCategory=resort&indicativeRateInr=120000",
    );
    render(<CostEstimatorScreen />);
    expect(screen.getByLabelText("Destination city")).toHaveProperty(
      "value",
      "Jaipur",
    );
    expect(screen.getByLabelText("Delegates or guests")).toHaveProperty(
      "value",
      "250",
    );
    expect(screen.getByLabelText("Segment")).toHaveProperty("value", "social");
    expect(
      screen.getByRole("heading", { name: "Itemized event estimate" }),
    ).toBeTruthy();
    expect(screen.getAllByText(/Indicative planning estimate/)).toHaveLength(2);
  });

  it("loads a selected venue from the public API when its rate is not in the URL", async () => {
    const venueId = "f2d6a75d-5ac2-45e2-bcec-3dca23dc7447";
    window.history.replaceState(
      {},
      "",
      `/tools/cost-estimator?venueId=${venueId}&city=Jaipur&guests=220&segment=social`,
    );
    const venue = {
      id: venueId,
      name: "Garden Convention Hotel",
      city: "Mumbai",
      area: "Bandra",
      category: "resort",
      guestRooms: 180,
      adjacentHotelRooms: null,
      indicativeRateInr: 275_000,
      eventCapacity: { value: 800, status: "indicative", scope: "venue_total" },
      hasBreakoutRooms: true,
      hasOutdoorSpace: true,
      hallCount: 0,
      dataConfidence: "indicative",
      isSample: false,
      photoUrl: null,
      venueSummary: null,
      needsVenueConfirmation: true,
      halls: [],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ data: { venue } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(<CostEstimatorScreen />);
    expect(
      await screen.findByText("Venue details loaded from the public catalog."),
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Selected venue indicative rate (INR)"),
    ).toHaveProperty("value", "275000");
    expect(screen.getByLabelText("Destination city")).toHaveProperty(
      "value",
      "Jaipur",
    );
    expect(screen.getByLabelText("Venue category")).toHaveProperty(
      "value",
      "resort",
    );
  });

  it("opens the share dialog, copies estimate text, and closes with Escape", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<CostEstimatorScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Share estimate" }));
    expect(
      screen.getByRole("dialog", { name: "Event cost estimate" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Copy summary" }));
    expect((await screen.findByRole("status")).textContent).toContain(
      "Summary copied.",
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("Event estimate"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect((await screen.findByRole("status")).textContent).toContain(
      "Link copied.",
    );
    expect(writeText).toHaveBeenLastCalledWith(
      expect.stringContaining("/tools/cost-estimator?"),
    );
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(
      screen.getByRole("link", { name: "WhatsApp" }),
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("prefills and calculates a shareable group travel plan", () => {
    window.history.replaceState(
      {},
      "",
      "/tools/travel?origin=Chennai&destination=Goa&delegates=80&outOfTownPercent=75&flightPercent=40&railRoadPercent=60&transferMode=bus&localShuttleDays=3",
    );
    render(<GroupTravelScreen />);
    expect(screen.getByLabelText("Origin city or hub")).toHaveProperty(
      "value",
      "Chennai",
    );
    expect(screen.getByLabelText("Destination city")).toHaveProperty(
      "value",
      "Goa",
    );
    expect(
      screen.getByText(/60 of 80 delegates are marked out of town/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Share travel plan" }));
    expect(
      screen.getByRole("dialog", { name: "Group travel estimate" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "WhatsApp" }).getAttribute("rel"),
    ).toBe("noopener noreferrer");
  });

  it("offers a selectable fallback when clipboard access is unavailable", async () => {
    vi.stubGlobal("navigator", {});
    render(<CostEstimatorScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Share estimate" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect((await screen.findByRole("status")).textContent).toContain(
      "Copy is unavailable",
    );
    const fallbackText = screen.getByLabelText("Copyable text");
    expect(fallbackText instanceof HTMLTextAreaElement).toBe(true);
    if (fallbackText instanceof HTMLTextAreaElement) {
      expect(fallbackText.value).toContain("/tools/cost-estimator?city=Mumbai");
    }
  });
});
