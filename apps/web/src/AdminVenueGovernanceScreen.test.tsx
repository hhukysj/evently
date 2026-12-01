// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "./auth-api.js";
import { AdminVenueGovernanceScreen } from "./AdminVenueGovernanceScreen.js";

const admin: CurrentUser = {
  id: "7660983b-946a-4281-a4c1-1b9ccce87d46",
  email: "admin@example.test",
  role: "admin",
  createdAt: "2026-10-20T08:00:00.000Z",
};

function response(data: unknown): Response {
  return new Response(JSON.stringify({ data }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("admin venue governance screen", () => {
  it("loads the claim queue and governance sections for administrators", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const path = new URL(String(input), window.location.origin).pathname;
        if (path.endsWith("/venue-claims")) {
          return Promise.resolve(response({ claims: [] }));
        }
        return Promise.resolve(response({ venues: [] }));
      }),
    );
    render(<AdminVenueGovernanceScreen user={admin} />);
    expect(
      await screen.findByRole("heading", { name: "Venue governance" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Venue claim review queue" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Venue catalog governance" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Cvent cross-check and import" }),
    ).toBeTruthy();
  });

  it("does not request admin data for a non-admin user", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(
      <AdminVenueGovernanceScreen user={{ ...admin, role: "customer" }} />,
    );
    expect(
      screen.getByRole("heading", { name: "Admin access required" }),
    ).toBeTruthy();
    await waitFor(() => expect(fetchMock).not.toHaveBeenCalled());
  });
});
