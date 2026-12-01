import { afterEach, describe, expect, it, vi } from "vitest";
import { ResendEmailDelivery } from "./email-delivery.js";

afterEach(() => vi.unstubAllGlobals());

describe("ResendEmailDelivery", () => {
  it("sends verification and reset links through the configured HTTPS adapter", async () => {
    const requests: Array<{ input: RequestInfo | URL; init: RequestInit }> = [];
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init) requests.push({ input, init });
      return Promise.resolve(new Response(null, { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const delivery = new ResendEmailDelivery(
      "test-only-key",
      "Evently <noreply@example.test>",
      "https://evently.example",
    );

    await delivery.sendVerificationEmail({
      email: "customer@example.test",
      token: "verify-token",
    });
    await delivery.sendPasswordResetEmail({
      email: "customer@example.test",
      token: "reset-token",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = requests[0];
    expect(first?.input).toBe("https://api.resend.com/emails");
    const request = first?.init;
    expect(request?.headers).toMatchObject({
      Authorization: "Bearer test-only-key",
      "Content-Type": "application/json",
    });
    expect(String(request?.body)).toContain("/verify-email?token=verify-token");
    expect(String(requests[1]?.init.body)).toContain(
      "/reset-password?token=reset-token",
    );
  });

  it("fails with a sanitized error when the provider rejects delivery", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response("private provider response", { status: 503 }),
        ),
      ),
    );
    const delivery = new ResendEmailDelivery(
      "private-api-key",
      "noreply@example.test",
      "https://evently.example",
    );

    await expect(
      delivery.sendVerificationEmail({
        email: "customer@example.test",
        token: "private-token",
      }),
    ).rejects.toThrow("Transactional email could not be delivered");
  });
});
