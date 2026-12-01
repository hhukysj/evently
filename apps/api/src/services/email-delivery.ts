import { randomUUID } from "node:crypto";

export interface VerificationEmail {
  email: string;
  token: string;
}

export interface PasswordResetEmail {
  email: string;
  token: string;
}

export interface EmailDeliveryProvider {
  readonly configured: boolean;
  sendVerificationEmail(message: VerificationEmail): Promise<void>;
  sendPasswordResetEmail(message: PasswordResetEmail): Promise<void>;
}

export interface DevelopmentEmailMessage {
  id: string;
  type: "email_verification" | "password_reset";
  email: string;
  token: string;
  createdAt: string;
}

export interface DevelopmentEmailInbox {
  listMessages(): DevelopmentEmailMessage[];
}

export class DevelopmentEmailDelivery implements EmailDeliveryProvider {
  readonly configured = true;
  private readonly messages: DevelopmentEmailMessage[] = [];

  constructor(environment: string) {
    if (environment !== "development") {
      throw new Error("Development email delivery is only available locally");
    }
  }

  async sendVerificationEmail(message: VerificationEmail): Promise<void> {
    this.capture("email_verification", message);
  }

  async sendPasswordResetEmail(message: PasswordResetEmail): Promise<void> {
    this.capture("password_reset", message);
  }

  listMessages(): DevelopmentEmailMessage[] {
    return this.messages.map((message) => ({ ...message }));
  }

  private capture(
    type: DevelopmentEmailMessage["type"],
    message: VerificationEmail | PasswordResetEmail,
  ): void {
    this.messages.unshift({
      id: randomUUID(),
      type,
      email: message.email,
      token: message.token,
      createdAt: new Date().toISOString(),
    });
    this.messages.length = Math.min(this.messages.length, 20);
  }
}

export class UnconfiguredEmailDelivery implements EmailDeliveryProvider {
  readonly configured = false;

  async sendVerificationEmail(): Promise<void> {
    throw new Error("Email delivery provider is not configured");
  }

  async sendPasswordResetEmail(): Promise<void> {
    throw new Error("Email delivery provider is not configured");
  }
}

export class ResendEmailDelivery implements EmailDeliveryProvider {
  readonly configured: boolean;

  constructor(
    private readonly apiKey: string | undefined,
    private readonly from: string | undefined,
    private readonly appOrigin: string,
  ) {
    this.configured = Boolean(apiKey && from);
  }

  async sendVerificationEmail(message: VerificationEmail): Promise<void> {
    const link = new URL("/verify-email", this.appOrigin);
    link.searchParams.set("token", message.token);
    await this.send({
      to: message.email,
      subject: "Verify your Evently email",
      action: "Verify your email address",
      link: link.toString(),
    });
  }

  async sendPasswordResetEmail(message: PasswordResetEmail): Promise<void> {
    const link = new URL("/reset-password", this.appOrigin);
    link.searchParams.set("token", message.token);
    await this.send({
      to: message.email,
      subject: "Reset your Evently password",
      action: "Choose a new password",
      link: link.toString(),
    });
  }

  private async send(message: {
    to: string;
    subject: string;
    action: string;
    link: string;
  }): Promise<void> {
    if (!this.apiKey || !this.from) {
      throw new Error("Email provider is not configured");
    }
    const safeLink = escapeHtml(message.link);
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: this.from,
          to: [message.to],
          subject: message.subject,
          text: `${message.action}: ${message.link}\n\nThis link expires in 30 minutes. If you did not request this email, you can ignore it.`,
          html: `<p>${message.action}:</p><p><a href="${safeLink}">${message.action}</a></p><p>This link expires in 30 minutes. If you did not request this email, you can ignore it.</p>`,
        }),
      });
      if (!response.ok) throw new Error("Email provider rejected delivery");
    } catch {
      throw new Error("Transactional email could not be delivered");
    }
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}
