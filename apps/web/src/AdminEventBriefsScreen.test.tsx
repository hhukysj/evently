// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "./auth-api.js";
import { AdminEventBriefsScreen } from "./AdminEventBriefsScreen.js";

const admin: CurrentUser = {
  id: "b5c52f75-5cc3-40e7-b28b-ff7399bb3b19",
  email: "admin@example.test",
  role: "admin",
  createdAt: "2026-10-20T08:00:00.000Z",
};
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
  notes: "Please include vegetarian catering.",
  status: "submitted",
  adminStatus: "new",
  submittedAt: "2099-01-01T00:00:00.000Z",
  withdrawnAt: null,
  createdAt: "2099-01-01T00:00:00.000Z",
  updatedAt: "2099-01-01T00:00:00.000Z",
  venues: [],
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
});

describe("admin event brief register", () => {
  it("shows submitted briefs and confirms handling-status changes with the API", async () => {
    let currentBrief = brief;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = String(input);
        if (path.startsWith("/api/v1/admin/event-briefs?")) {
          return response({
            eventBriefs: [currentBrief],
            pagination: { page: 1, pageSize: 20, total: 1 },
          });
        }
        if (path === "/api/v1/auth/csrf")
          return response({ csrfToken: "csrf-test" });
        if (
          path === `/api/v1/admin/event-briefs/${briefId}/status` &&
          init?.method === "POST"
        ) {
          currentBrief = {
            ...currentBrief,
            adminStatus: "in_review",
          };
          expect(JSON.parse(String(init.body))).toEqual({
            status: "in_review",
          });
          return response({ eventBrief: currentBrief });
        }
        throw new Error(`Unexpected request: ${path}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminEventBriefsScreen user={admin} />);
    expect(
      await screen.findByText(/Please include vegetarian catering/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Set in review" }));

    expect((await screen.findByRole("status")).textContent).toContain(
      '"Partner summit" moved to in review.',
    );
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith(`/event-briefs/${briefId}/status`) &&
          init?.method === "POST",
      ),
    ).toBe(true);
  });

  it("does not load the admin register for non-administrators", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminEventBriefsScreen user={{ ...admin, role: "customer" }} />);
    expect(screen.getByText("Administrator access required")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
