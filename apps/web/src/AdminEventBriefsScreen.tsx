import { useEffect, useState } from "react";
import {
  canTransitionEventBriefAdminStatus,
  type EventBriefAdminStatus,
  type EventBriefDto,
} from "@evently/shared";
import type { CurrentUser } from "./auth-api.js";
import {
  EventBriefApiError,
  listAdminEventBriefs,
  updateAdminEventBriefStatus,
} from "./event-briefs-api.js";

const pageSize = 20;
const adminStatuses: readonly EventBriefAdminStatus[] = [
  "new",
  "in_review",
  "closed",
];

function messageFor(error: unknown): string {
  return error instanceof EventBriefApiError
    ? error.message
    : "Unable to load event briefs. Please try again.";
}

export function AdminEventBriefsScreen({ user }: { user: CurrentUser | null }) {
  const [briefs, setBriefs] = useState<EventBriefDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<EventBriefAdminStatus | "">(
    "",
  );
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loadedKey, setLoadedKey] = useState("");
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const requestKey = `${page}:${statusFilter}:${revision}`;
  const loading = user?.role === "admin" && loadedKey !== requestKey;

  useEffect(() => {
    if (user?.role !== "admin") return;
    const controller = new AbortController();
    void listAdminEventBriefs(
      {
        page,
        pageSize,
        ...(statusFilter ? { adminStatus: statusFilter } : {}),
      },
      controller.signal,
    )
      .then((result) => {
        setBriefs(result.eventBriefs);
        setTotal(result.pagination.total);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(messageFor(reason));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedKey(requestKey);
      });
    return () => controller.abort();
  }, [page, requestKey, revision, statusFilter, user?.role]);

  async function updateStatus(
    brief: EventBriefDto,
    status: EventBriefAdminStatus,
  ) {
    setSavingId(brief.id);
    setError("");
    setNotice("");
    try {
      await updateAdminEventBriefStatus(brief.id, status);
      setNotice(`"${brief.title}" moved to ${status.replace("_", " ")}.`);
      setPage(1);
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(messageFor(reason));
    } finally {
      setSavingId("");
    }
  }

  if (user?.role !== "admin") {
    return (
      <section className="venue-screen">
        <h2>Administrator access required</h2>
        <p>Event brief administration is restricted to administrators.</p>
      </section>
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <section className="venue-screen event-brief-screen">
      <h2>Event brief register</h2>
      <p>
        Review submitted event briefs and update their Evently handling status.
        Status changes are audited and notify the customer.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
          <button
            className="text-link"
            type="button"
            onClick={() => {
              setError("");
              setRevision((value) => value + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      {notice && (
        <p className="status" role="status">
          {notice}
        </p>
      )}
      <label>
        Filter by handling status
        <select
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value as EventBriefAdminStatus | "");
            setPage(1);
            setError("");
          }}
        >
          <option value="">All statuses</option>
          {adminStatuses.map((status) => (
            <option key={status} value={status}>
              {status.replace("_", " ")}
            </option>
          ))}
        </select>
      </label>
      {loading ? (
        <p role="status">Loading event briefs…</p>
      ) : briefs.length === 0 ? (
        <p>No submitted event briefs match this filter.</p>
      ) : (
        <div className="event-brief-list">
          {briefs.map((brief) => (
            <article className="event-brief-card" key={brief.id}>
              <div className="event-brief-heading">
                <h3>{brief.title}</h3>
                <span className="event-brief-status">
                  {brief.adminStatus.replace("_", " ")}
                </span>
              </div>
              <dl className="event-brief-facts">
                <div>
                  <dt>Event</dt>
                  <dd>
                    {brief.eventType ?? "Not specified"} · {brief.segment}
                  </dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>{brief.city}</dd>
                </div>
                <div>
                  <dt>Date and timezone</dt>
                  <dd>
                    {brief.eventDate} · {brief.timezone}
                  </dd>
                </div>
                <div>
                  <dt>Delegates or guests</dt>
                  <dd>{brief.delegateCount}</dd>
                </div>
                <div>
                  <dt>Submitted</dt>
                  <dd>{brief.submittedAt ?? "Not available"}</dd>
                </div>
              </dl>
              {brief.notes && <p>Customer notes: {brief.notes}</p>}
              <h4>Shortlisted venues</h4>
              <ul>
                {brief.venues.map((item) => (
                  <li key={item.venueId}>
                    {item.venue?.name ?? "Venue unavailable"}
                    {item.venue ? ` · ${item.venue.city}` : ""}
                  </li>
                ))}
              </ul>
              <div className="event-brief-actions">
                {adminStatuses
                  .filter((status) =>
                    canTransitionEventBriefAdminStatus(
                      brief.adminStatus,
                      status,
                    ),
                  )
                  .map((status) => (
                    <button
                      className="button button-secondary"
                      type="button"
                      key={status}
                      disabled={savingId !== ""}
                      onClick={() => void updateStatus(brief, status)}
                    >
                      {savingId === brief.id
                        ? "Saving…"
                        : `Set ${status.replace("_", " ")}`}
                    </button>
                  ))}
              </div>
            </article>
          ))}
        </div>
      )}
      <div className="event-brief-actions" aria-label="Event brief pages">
        <button
          className="button button-secondary"
          type="button"
          disabled={page <= 1 || loading}
          onClick={() => setPage((value) => value - 1)}
        >
          Previous
        </button>
        <span>
          Page {page} of {totalPages}
        </span>
        <button
          className="button button-secondary"
          type="button"
          disabled={page >= totalPages || loading}
          onClick={() => setPage((value) => value + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}
