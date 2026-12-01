// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContactSupportScreen, TermsScreen } from "./TrustScreens.js";

const customer = {
  id: "7528f841-005a-4da9-ad77-c48c8213e857",
  email: "customer@example.test",
  role: "customer" as const,
  createdAt: "2026-01-01T00:00:00.000Z",
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("public trust pages and support reporting", () => {
  it("identifies the Terms page as working copy that needs legal review", () => {
    render(<TermsScreen />);

    expect(
      screen.getByRole("heading", { name: "Terms of Service" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/require legal review before public launch/),
    ).toBeTruthy();
  });

  it("submits a support report through the report API", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ data: { csrfToken: "csrf" } }));
      }
      if (path === "/api/v1/reports" && init?.method === "POST") {
        return Promise.resolve(
          jsonResponse(
            {
              data: {
                report: {
                  id: "d9c4f959-a658-4dad-8c36-946c30a306e7",
                  targetType: "support",
                  targetId: null,
                  description: "Please help update my account contact details.",
                  status: "pending",
                  createdAt: "2026-01-03T00:00:00.000Z",
                },
              },
            },
            201,
          ),
        );
      }
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ContactSupportScreen user={customer} />);

    fireEvent.change(screen.getByLabelText("How can we help?"), {
      target: { value: "Please help update my account contact details." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit report" }));

    expect(
      await screen.findByText("Your report was submitted for review."),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/reports",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
