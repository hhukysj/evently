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
        if (path.endsWith("/venues/manage")) {
          return Promise.resolve(response({ venues: [] }));
        }
        if (path.endsWith("/venues/overview")) {
          return Promise.resolve(
            response({
              venues: 0,
              visibleHalls: 0,
              hiddenHalls: 0,
              flaggedDuplicates: 0,
              cventDiscrepancies: 0,
              pendingClaims: 0,
              pendingBriefs: 0,
            }),
          );
        }
        if (path.endsWith("/csv-import/batches")) {
          return Promise.resolve(response({ batches: [] }));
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
    expect(
      screen.getByRole("heading", { name: "Venue overview" }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Search venues")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Download master CSV" }),
    ).toHaveProperty(
      "href",
      `${window.location.origin}/api/v1/admin/venues/export?dataset=master&format=csv`,
    );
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
