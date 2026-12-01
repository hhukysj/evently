import { useEffect, useState, type FormEvent } from "react";
import type { AdminReviewDto, ReportDto, ReportInput } from "@evently/shared";
import type { CurrentUser } from "./auth-api.js";
import {
  closeReport,
  fetchAdminTrustQueues,
  moderateReview,
  submitReport,
} from "./trust-api.js";

const trustPages = {
  terms: {
    title: "Terms of Service",
    introduction:
      "These MVP terms explain how Evently connects customers with independent event-service professionals. They are a working product notice and require legal review before public launch.",
    sections: [
      [
        "Using Evently",
        "Keep account details accurate, protect your sign-in credentials, and use the service lawfully. You are responsible for the content you submit.",
      ],
      [
        "Booking requests",
        "A request shares an event brief with a professional. It is not a confirmed booking until the professional accepts it. Evently does not process payments or guarantee service delivery.",
      ],
      [
        "Independent professionals",
        "Professionals are responsible for the services they describe and deliver. Customers and professionals should confirm scope, timing, and any terms directly in the booking conversation.",
      ],
      [
        "Content and moderation",
        "Do not submit unlawful, deceptive, abusive, or private information you are not authorized to share. Evently may hide content or restrict accounts to protect people and the service.",
      ],
      [
        "Support",
        "Use the Contact and Support page to raise a concern. These terms need review by qualified counsel for the launch jurisdiction.",
      ],
    ],
  },
  privacy: {
    title: "Privacy Policy",
    introduction:
      "This MVP notice summarizes the personal information Evently uses to operate accounts, booking requests, conversations, reviews, and safety reports. It requires privacy and legal review before launch.",
    sections: [
      [
        "Information used",
        "Evently stores account email and authentication records; event briefs and booking status; messages exchanged by booking participants; reviews; and reports submitted for support or moderation.",
      ],
      [
        "How information is used",
        "Information is used to authenticate users, connect booking participants, operate the marketplace, prevent abuse, and respond to reports. Public service pages show published reviews without customer account details.",
      ],
      [
        "Sharing",
        "Booking details and conversation messages are available to the customer and professional on that booking. Reports are available to authorized administrators. Verification and password-reset emails are sent through the configured transactional email provider.",
      ],
      [
        "Retention and account requests",
        "Booking history, reviews, reports, and audit records may be retained for service integrity. A self-service account deletion and export workflow is not yet available; use Contact and Support for a privacy request.",
      ],
      [
        "Security and contact",
        "Evently uses session security and access controls but cannot promise absolute security. Never include passwords, tokens, or payment credentials in a report or support request.",
      ],
    ],
  },
  guidelines: {
    title: "Community Guidelines",
    introduction:
      "Evently is for respectful, reliable collaboration between customers and event-service professionals.",
    sections: [
      [
        "Be accurate",
        "Describe services, event details, and reviews honestly. Reviews must relate to a completed Evently booking.",
      ],
      [
        "Respect privacy",
        "Do not post private contact details, account credentials, or another person's personal information without permission.",
      ],
      [
        "Keep communication respectful",
        "Harassment, threats, discrimination, spam, and deceptive requests are not allowed.",
      ],
      [
        "Report concerns",
        "Use the report controls on service and review pages or the Contact and Support form. Administrators review submitted reports and may hide content or take account action.",
      ],
    ],
  },
} as const;

export function TermsScreen() {
  return <TrustDocument page={trustPages.terms} />;
}

export function PrivacyScreen() {
  return <TrustDocument page={trustPages.privacy} />;
}

export function CommunityGuidelinesScreen() {
  return <TrustDocument page={trustPages.guidelines} />;
}

function TrustDocument({
  page,
}: {
  page: (typeof trustPages)[keyof typeof trustPages];
}) {
  return (
    <article className="trust-document">
      <p className="eyebrow">Evently policies</p>
      <h2>{page.title}</h2>
      <p>{page.introduction}</p>
      <dl>
        {page.sections.map(([heading, body]) => (
          <div key={heading}>
            <dt>{heading}</dt>
            <dd>{body}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

export function ReportSubmissionForm({
  user,
  targetType = "support",
  targetId = null,
}: {
  user: CurrentUser | null;
  targetType?: ReportInput["targetType"];
  targetId?: string | null;
}) {
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const returnTo = window.location.pathname;

  if (!user) {
    return (
      <p className="muted">
        Sign in to submit a report.{" "}
        <a href={`/login?returnTo=${encodeURIComponent(returnTo)}`}>Sign in</a>
      </p>
    );
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || submitted) return;
    setSubmitting(true);
    setError("");
    try {
      await submitReport({ targetType, targetId, description });
      setSubmitted(true);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Report could not be sent.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <p className="form-success" role="status">
        Your report was submitted for review.
      </p>
    );
  }
  return (
    <form className="trust-form" onSubmit={(event) => void submit(event)}>
      <label
        htmlFor={`report-description-${targetType}-${targetId ?? "support"}`}
      >
        {targetType === "support"
          ? "How can we help?"
          : "What should our team review?"}
      </label>
      <textarea
        id={`report-description-${targetType}-${targetId ?? "support"}`}
        minLength={10}
        maxLength={2000}
        onChange={(event) => setDescription(event.currentTarget.value)}
        required
        rows={5}
        value={description}
      />
      <p className="field-hint">
        Do not include passwords, session tokens, or payment credentials.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="button" disabled={submitting} type="submit">
        {submitting ? "Sending report…" : "Submit report"}
      </button>
    </form>
  );
}

export function ContactSupportScreen({ user }: { user: CurrentUser | null }) {
  return (
    <article className="trust-document">
      <p className="eyebrow">Contact Evently</p>
      <h2>Contact and Support</h2>
      <p>
        Send a support request or report a concern. An authorized Evently
        administrator can review submitted requests.
      </p>
      <ReportSubmissionForm user={user} />
    </article>
  );
}

type QueueState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; reviews: AdminReviewDto[]; reports: ReportDto[] };

export function AdminTrustScreen({ user }: { user: CurrentUser | null }) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<QueueState>({ status: "loading" });
  const [pendingId, setPendingId] = useState("");
  const [reasonByReview, setReasonByReview] = useState<Record<string, string>>(
    {},
  );
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void fetchAdminTrustQueues()
      .then((queues) => {
        if (active) setState({ status: "success", ...queues });
      })
      .catch((reason: unknown) => {
        if (active) {
          setState({
            status: "error",
            message:
              reason instanceof Error
                ? reason.message
                : "Moderation queues could not be loaded.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [revision]);

  async function reviewAction(reviewId: string, action: "hide" | "restore") {
    const reason = reasonByReview[reviewId]?.trim() ?? "";
    if (reason.length < 8 || pendingId) return;
    setPendingId(reviewId);
    setError("");
    setMessage("");
    try {
      await moderateReview(reviewId, action, reason);
      setMessage(action === "hide" ? "Review hidden." : "Review restored.");
      setRevision((value) => value + 1);
    } catch (reasonError) {
      setError(
        reasonError instanceof Error
          ? reasonError.message
          : "Review action failed.",
      );
    } finally {
      setPendingId("");
    }
  }

  async function reportAction(
    reportId: string,
    status: "resolved" | "dismissed",
  ) {
    if (pendingId) return;
    setPendingId(reportId);
    setError("");
    setMessage("");
    try {
      await closeReport(reportId, status);
      setMessage(
        status === "resolved" ? "Report resolved." : "Report dismissed.",
      );
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Report action failed.",
      );
    } finally {
      setPendingId("");
    }
  }

  if (user?.role !== "admin") {
    return (
      <section className="auth-card">
        <h2>Trust moderation</h2>
        <p role="alert">Administrator access is required.</p>
      </section>
    );
  }
  return (
    <section className="trust-admin" aria-busy={state.status === "loading"}>
      <div className="booking-list-heading">
        <div>
          <p className="eyebrow">Safety and trust</p>
          <h2>Reports and reviews</h2>
        </div>
        <button
          className="button button-secondary"
          onClick={() => setRevision((value) => value + 1)}
          type="button"
        >
          Refresh queues
        </button>
      </div>
      {message && (
        <p className="form-success" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {state.status === "loading" && (
        <p role="status">Loading moderation queues…</p>
      )}
      {state.status === "error" && (
        <>
          <p role="alert" className="form-error">
            {state.message}
          </p>
          <button
            className="button button-secondary"
            onClick={() => setRevision((value) => value + 1)}
            type="button"
          >
            Retry
          </button>
        </>
      )}
      {state.status === "success" && (
        <>
          <section aria-label="Submitted reports">
            <h3>Reports ({state.reports.length})</h3>
            {state.reports.length === 0 ? (
              <p className="muted">No reports have been submitted.</p>
            ) : (
              state.reports.map((report) => (
                <article className="trust-queue-card" key={report.id}>
                  <p>
                    <strong>{report.targetType}</strong> · {report.status}
                  </p>
                  {report.targetId && (
                    <p className="muted">Target ID: {report.targetId}</p>
                  )}
                  <p>{report.description}</p>
                  {report.status === "pending" && (
                    <div className="booking-actions">
                      <button
                        className="button"
                        disabled={pendingId !== ""}
                        onClick={() => void reportAction(report.id, "resolved")}
                        type="button"
                      >
                        Resolve
                      </button>
                      <button
                        className="button button-secondary"
                        disabled={pendingId !== ""}
                        onClick={() =>
                          void reportAction(report.id, "dismissed")
                        }
                        type="button"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </article>
              ))
            )}
          </section>
          <section aria-label="Review moderation">
            <h3>Reviews ({state.reviews.length})</h3>
            {state.reviews.length === 0 ? (
              <p className="muted">No reviews have been submitted.</p>
            ) : (
              state.reviews.map((review) => (
                <AdminReviewCard
                  key={review.id}
                  pending={pendingId === review.id || pendingId !== ""}
                  reason={reasonByReview[review.id] ?? ""}
                  review={review}
                  onReasonChange={(value) =>
                    setReasonByReview((current) => ({
                      ...current,
                      [review.id]: value,
                    }))
                  }
                  onAction={(action) => void reviewAction(review.id, action)}
                />
              ))
            )}
          </section>
        </>
      )}
    </section>
  );
}

function AdminReviewCard({
  review,
  reason,
  pending,
  onReasonChange,
  onAction,
}: {
  review: AdminReviewDto;
  reason: string;
  pending: boolean;
  onReasonChange: (value: string) => void;
  onAction: (action: "hide" | "restore") => void;
}) {
  return (
    <article className="trust-queue-card">
      <p>
        <strong>{review.rating} out of 5</strong> · {review.moderationStatus}
      </p>
      <p>{review.comment ?? "No written comment."}</p>
      <time dateTime={review.createdAt}>
        {new Date(review.createdAt).toLocaleString()}
      </time>
      <label htmlFor={`review-reason-${review.id}`}>Moderation reason</label>
      <input
        id={`review-reason-${review.id}`}
        minLength={8}
        maxLength={500}
        onChange={(event) => onReasonChange(event.currentTarget.value)}
        value={reason}
      />
      <div className="booking-actions">
        {review.moderationStatus === "published" ? (
          <button
            className="button button-danger"
            disabled={pending || reason.trim().length < 8}
            onClick={() => onAction("hide")}
            type="button"
          >
            Hide review
          </button>
        ) : (
          <button
            className="button"
            disabled={pending || reason.trim().length < 8}
            onClick={() => onAction("restore")}
            type="button"
          >
            Restore review
          </button>
        )}
      </div>
    </article>
  );
}

export function ReportReviewControl({
  user,
  targetType,
  targetId,
}: {
  user: CurrentUser | null;
  targetType: Exclude<ReportInput["targetType"], "support">;
  targetId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="report-control"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        Report this {targetType === "service_listing" ? "service" : targetType}
      </summary>
      {open && (
        <ReportSubmissionForm
          user={user}
          targetType={targetType}
          targetId={targetId}
        />
      )}
    </details>
  );
}
