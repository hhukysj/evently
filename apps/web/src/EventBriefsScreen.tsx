import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  eventBriefCreateInputSchema,
  eventBriefUpdateInputSchema,
  type EventBriefDto,
  type PublicVenueListResponse,
} from "@evently/shared";
import type { CurrentUser } from "./auth-api.js";
import {
  createEventBrief,
  EventBriefApiError,
  listEventBriefs,
  submitEventBrief,
  updateEventBrief,
  withdrawEventBrief,
} from "./event-briefs-api.js";
import { getVenue, listVenues } from "./venues-api.js";

interface BriefForm {
  title: string;
  segment: "corporate" | "social";
  eventType: string;
  city: string;
  eventDate: string;
  timezone: string;
  dateFlexible: boolean;
  delegateCount: string;
  guestRoomsNeeded: string;
  roomNights: string;
  budgetInr: string;
  cateringPreference: string;
  avRequirements: string;
  notes: string;
  shortlistedVenueIds: string[];
}

const emptyForm: BriefForm = {
  title: "",
  segment: "corporate",
  eventType: "",
  city: "",
  eventDate: "",
  timezone: "Asia/Kolkata",
  dateFlexible: false,
  delegateCount: "100",
  guestRoomsNeeded: "",
  roomNights: "",
  budgetInr: "",
  cateringPreference: "",
  avRequirements: "",
  notes: "",
  shortlistedVenueIds: [],
};

function initialForm(): BriefForm {
  const query = new URLSearchParams(window.location.search);
  const venueIds = [
    ...query.getAll("venueId"),
    ...(query.get("venueIds")?.split(",") ?? []),
  ].filter(Boolean);
  const numeric = (key: string, fallback: string) => {
    const value = query.get(key);
    return value && /^\d+$/.test(value) ? value : fallback;
  };
  return {
    ...emptyForm,
    city: query.get("city") ?? "",
    segment: query.get("segment") === "social" ? "social" : "corporate",
    eventType: query.get("eventType") ?? "",
    eventDate: query.get("eventDate") ?? "",
    delegateCount: numeric("delegateCount", numeric("guests", "100")),
    guestRoomsNeeded: numeric("guestRoomsNeeded", ""),
    roomNights: numeric("roomNights", ""),
    budgetInr: numeric("budgetInr", ""),
    shortlistedVenueIds: [...new Set(venueIds)].slice(0, 3),
  };
}

function formFromBrief(brief: EventBriefDto): BriefForm {
  return {
    title: brief.title,
    segment: brief.segment,
    eventType: brief.eventType ?? "",
    city: brief.city,
    eventDate: brief.eventDate,
    timezone: brief.timezone,
    dateFlexible: brief.dateFlexible,
    delegateCount: String(brief.delegateCount),
    guestRoomsNeeded:
      brief.guestRoomsNeeded === null ? "" : String(brief.guestRoomsNeeded),
    roomNights: brief.roomNights === null ? "" : String(brief.roomNights),
    budgetInr: brief.budgetInr === null ? "" : String(brief.budgetInr),
    cateringPreference: brief.cateringPreference ?? "",
    avRequirements: brief.avRequirements ?? "",
    notes: brief.notes ?? "",
    shortlistedVenueIds: brief.venues.map((item) => item.venueId),
  };
}

function numericOrNull(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

function formPayload(form: BriefForm) {
  return {
    title: form.title,
    segment: form.segment,
    eventType: form.eventType,
    city: form.city,
    eventDate: form.eventDate,
    timezone: form.timezone,
    dateFlexible: form.dateFlexible,
    delegateCount: Number(form.delegateCount),
    guestRoomsNeeded: numericOrNull(form.guestRoomsNeeded),
    roomNights: numericOrNull(form.roomNights),
    budgetInr: numericOrNull(form.budgetInr),
    cateringPreference: form.cateringPreference.trim() || null,
    avRequirements: form.avRequirements.trim() || null,
    notes: form.notes.trim() || null,
    shortlistedVenueIds: form.shortlistedVenueIds,
  };
}

function errorText(error: unknown): string {
  if (error instanceof EventBriefApiError && error.status === 403) {
    return "Your account must have a verified email before you can submit an event brief. Verify your email, then try again.";
  }
  return error instanceof Error
    ? error.message
    : "The event brief could not be saved. Please try again.";
}

export function EventBriefsScreen({
  user,
  userLoading,
}: {
  user: CurrentUser | null;
  userLoading: boolean;
}) {
  const [briefs, setBriefs] = useState<EventBriefDto[]>([]);
  const [venues, setVenues] = useState<PublicVenueListResponse["items"]>([]);
  const [form, setForm] = useState<BriefForm>(initialForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [venuePage, setVenuePage] = useState(1);
  const [venueTotalPages, setVenueTotalPages] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState("");
  const idempotencyAttempt = useRef<{ signature: string; key: string } | null>(
    null,
  );
  const prefilledVenueIds = useRef(form.shortlistedVenueIds);
  const selectedVenueIds = useMemo(
    () => new Set(form.shortlistedVenueIds),
    [form.shortlistedVenueIds],
  );
  const loadKey = `${revision}:${venuePage}`;
  const loading =
    Boolean(user && user.role === "customer") && loadedKey !== loadKey;

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const [briefResult, venueResult] = await Promise.all([
        listEventBriefs({ page: 1, pageSize: 50 }, signal),
        listVenues(
          new URLSearchParams({ page: String(venuePage), pageSize: "50" }),
          signal,
        ),
      ]);
      setBriefs(briefResult.eventBriefs);
      setVenueTotalPages(venueResult.totalPages);
      const missingSelectedIds = prefilledVenueIds.current.filter(
        (id) => !venueResult.items.some((venue) => venue.id === id),
      );
      const selectedDetails = await Promise.all(
        missingSelectedIds.map(async (id) => {
          try {
            const detail = await getVenue(id, signal);
            const { halls, ...card } = detail;
            void halls;
            return card;
          } catch {
            return undefined;
          }
        }),
      );
      setVenues([
        ...venueResult.items,
        ...selectedDetails.filter((venue) => venue !== undefined),
      ]);
      setLoadError("");
    },
    [venuePage],
  );

  useEffect(() => {
    if (userLoading || !user || user.role !== "customer") {
      return;
    }
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => refresh(controller.signal))
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorText(reason));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedKey(loadKey);
      });
    return () => controller.abort();
  }, [loadKey, refresh, user, userLoading]);

  function edit(brief: EventBriefDto) {
    setVenues((current) => {
      const additions = brief.venues.flatMap((item) =>
        item.venue ? [item.venue] : [],
      );
      return [
        ...current,
        ...additions.filter(
          (venue) => !current.some((item) => item.id === venue.id),
        ),
      ];
    });
    setEditingId(brief.id);
    setForm(formFromBrief(brief));
    setMessage("");
    setError("");
  }

  function toggleVenue(venueId: string) {
    setForm((current) => {
      const exists = current.shortlistedVenueIds.includes(venueId);
      if (!exists && current.shortlistedVenueIds.length >= 3) return current;
      return {
        ...current,
        shortlistedVenueIds: exists
          ? current.shortlistedVenueIds.filter((id) => id !== venueId)
          : [...current.shortlistedVenueIds, venueId],
      };
    });
  }

  async function save(submit: boolean) {
    setSaving(true);
    setError("");
    setMessage("");
    const payload = formPayload(form);
    try {
      if (editingId) {
        const parsed = eventBriefUpdateInputSchema.safeParse(payload);
        if (!parsed.success) {
          setError(
            parsed.error.issues[0]?.message ?? "Check the event brief details.",
          );
          return;
        }
        await updateEventBrief(editingId, parsed.data);
        if (submit) await submitEventBrief(editingId);
        setMessage(
          submit ? "Brief submitted and saved in Evently." : "Draft saved.",
        );
      } else {
        const signature = JSON.stringify([payload, submit]);
        if (idempotencyAttempt.current?.signature !== signature) {
          idempotencyAttempt.current = { signature, key: crypto.randomUUID() };
        }
        const parsed = eventBriefCreateInputSchema.safeParse({
          ...payload,
          idempotencyKey: idempotencyAttempt.current.key,
          submitImmediately: submit,
        });
        if (!parsed.success) {
          setError(
            parsed.error.issues[0]?.message ?? "Check the event brief details.",
          );
          return;
        }
        const result = await createEventBrief(parsed.data);
        idempotencyAttempt.current = null;
        setEditingId(submit ? null : result.eventBrief.id);
        setMessage(
          submit
            ? "Brief submitted to Evently. Eligible claimed suppliers can respond; this is not a booking confirmation."
            : "Draft saved. You can edit it or submit it to Evently later.",
        );
      }
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  }

  async function submitDraft(brief: EventBriefDto) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await submitEventBrief(brief.id);
      setMessage(
        "Brief submitted to Evently. Eligible claimed suppliers can respond; this is not a booking confirmation.",
      );
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  }

  async function withdraw(brief: EventBriefDto) {
    if (
      !window.confirm(
        "Withdraw this event brief? It will no longer be active in Evently.",
      )
    )
      return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await withdrawEventBrief(brief.id);
      setMessage("Event brief withdrawn.");
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  }

  if (userLoading)
    return (
      <div className="venue-screen">
        <p role="status">Checking your sign-in status…</p>
      </div>
    );
  if (!user) {
    const returnTo = `${window.location.pathname}${window.location.search}`;
    return (
      <div className="venue-screen">
        <h2>Your event briefs</h2>
        <p>Sign in with a customer account to save and manage event briefs.</p>
        <a
          className="button"
          href={`/login?returnTo=${encodeURIComponent(returnTo)}`}
        >
          Sign in to continue
        </a>
      </div>
    );
  }
  if (user.role !== "customer") {
    return (
      <div className="venue-screen">
        <h2>Customer account required</h2>
        <p>Event briefs are available to customer accounts.</p>
      </div>
    );
  }

  return (
    <div className="venue-screen event-brief-screen">
      <p className="eyebrow">VenueIQ planning</p>
      <h2>Your event briefs</h2>
      <p>
        Save an event brief and shortlist up to three venues. Submitting shares
        it with Evently and eligible claimed suppliers. Supplier responses
        appear here; submission is not a booking confirmation.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loadError && (
        <p className="form-error" role="alert">
          {loadError}{" "}
          <button
            className="text-link"
            type="button"
            onClick={() => setRevision((value) => value + 1)}
          >
            Retry
          </button>
        </p>
      )}
      {message && (
        <p className="status" role="status">
          {message}
        </p>
      )}
      {loading ? (
        <p role="status">Loading event briefs…</p>
      ) : briefs.length === 0 ? (
        <p>No event briefs yet.</p>
      ) : (
        <div className="event-brief-list">
          {briefs.map((brief) => (
            <article className="event-brief-card" key={brief.id}>
              <div className="event-brief-heading">
                <h3>{brief.title}</h3>
                <span
                  className={`event-brief-status event-brief-status-${brief.status}`}
                >
                  {brief.status}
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
                  <dt>Date</dt>
                  <dd>
                    {brief.eventDate}
                    {brief.dateFlexible ? " (flexible)" : ""} · {brief.timezone}
                  </dd>
                </div>
                <div>
                  <dt>Delegates or guests</dt>
                  <dd>{brief.delegateCount}</dd>
                </div>
                <div>
                  <dt>Guest rooms</dt>
                  <dd>
                    {brief.guestRoomsNeeded ?? "Not specified"}
                    {brief.roomNights !== null
                      ? ` · ${brief.roomNights} room nights`
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt>Budget</dt>
                  <dd>
                    {brief.budgetInr === null
                      ? "Not specified"
                      : new Intl.NumberFormat("en-IN", {
                          style: "currency",
                          currency: "INR",
                          maximumFractionDigits: 0,
                        }).format(brief.budgetInr)}
                  </dd>
                </div>
              </dl>
              {brief.cateringPreference && (
                <p>Catering: {brief.cateringPreference}</p>
              )}
              {brief.avRequirements && (
                <p>AV requirements: {brief.avRequirements}</p>
              )}
              {brief.notes && <p>Notes: {brief.notes}</p>}
              <h4>Shortlisted venues</h4>
              <ul className="event-brief-venue-list">
                {brief.venues.map((item) => (
                  <li key={item.venueId}>
                    <span>
                      {item.venue?.name ?? "Venue unavailable"}
                      {item.venue ? ` · ${item.venue.city}` : ""}
                    </span>
                    <span className="event-brief-status">{item.status}</span>
                    {item.response && (
                      <p>
                        {item.response.amountInr === null
                          ? "Quote amount not provided"
                          : new Intl.NumberFormat("en-IN", {
                              style: "currency",
                              currency: "INR",
                              maximumFractionDigits: 0,
                            }).format(item.response.amountInr)}
                        {item.response.note ? ` · ${item.response.note}` : ""}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              {brief.status === "submitted" && (
                <p>
                  Submitted to Evently · {brief.adminStatus.replace("_", " ")}.
                  Eligible claimed suppliers can respond; supplier quotations
                  appear above.
                </p>
              )}
              {brief.status === "draft" && (
                <div className="event-brief-actions">
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={saving}
                    onClick={() => edit(brief)}
                  >
                    Edit draft
                  </button>
                  <button
                    className="button"
                    type="button"
                    disabled={saving}
                    onClick={() => void submitDraft(brief)}
                  >
                    Submit to Evently
                  </button>
                  <button
                    className="text-link"
                    type="button"
                    disabled={saving}
                    onClick={() => void withdraw(brief)}
                  >
                    Withdraw
                  </button>
                </div>
              )}
              {brief.status === "submitted" && (
                <button
                  className="text-link"
                  type="button"
                  disabled={saving}
                  onClick={() => void withdraw(brief)}
                >
                  Withdraw brief
                </button>
              )}
            </article>
          ))}
        </div>
      )}

      <section
        className="event-brief-editor"
        aria-labelledby="event-brief-form-title"
      >
        <h3 id="event-brief-form-title">
          {editingId ? "Edit your draft" : "Create an event brief"}
        </h3>
        <form
          className="planning-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save(false);
          }}
        >
          <label>
            Brief title
            <input
              required
              maxLength={160}
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
            />
          </label>
          <div className="venue-filter-grid">
            <label>
              Planning segment
              <select
                value={form.segment}
                onChange={(event) =>
                  setForm({
                    ...form,
                    segment: event.target.value as BriefForm["segment"],
                  })
                }
              >
                <option value="corporate">Corporate</option>
                <option value="social">Social</option>
              </select>
            </label>
            <label>
              Event type
              <input
                required
                maxLength={120}
                value={form.eventType}
                onChange={(event) =>
                  setForm({ ...form, eventType: event.target.value })
                }
              />
            </label>
            <label>
              City
              <input
                required
                maxLength={120}
                value={form.city}
                onChange={(event) =>
                  setForm({ ...form, city: event.target.value })
                }
              />
            </label>
            <label>
              Event date
              <input
                required
                type="date"
                value={form.eventDate}
                onChange={(event) =>
                  setForm({ ...form, eventDate: event.target.value })
                }
              />
            </label>
            <label>
              Timezone (IANA)
              <input
                required
                maxLength={100}
                value={form.timezone}
                onChange={(event) =>
                  setForm({ ...form, timezone: event.target.value })
                }
              />
            </label>
            <label>
              Delegates or guests
              <input
                required
                type="number"
                min="1"
                max="100000"
                value={form.delegateCount}
                onChange={(event) =>
                  setForm({ ...form, delegateCount: event.target.value })
                }
              />
            </label>
            <label>
              Guest rooms needed (optional)
              <input
                type="number"
                min="0"
                max="100000"
                value={form.guestRoomsNeeded}
                onChange={(event) =>
                  setForm({ ...form, guestRoomsNeeded: event.target.value })
                }
              />
            </label>
            <label>
              Room nights (optional)
              <input
                type="number"
                min="0"
                max="365000"
                value={form.roomNights}
                onChange={(event) =>
                  setForm({ ...form, roomNights: event.target.value })
                }
              />
            </label>
            <label>
              Budget in INR (optional)
              <input
                type="number"
                min="0"
                max="2147483647"
                value={form.budgetInr}
                onChange={(event) =>
                  setForm({ ...form, budgetInr: event.target.value })
                }
              />
            </label>
            <label>
              Catering preference (optional)
              <input
                maxLength={500}
                value={form.cateringPreference}
                onChange={(event) =>
                  setForm({ ...form, cateringPreference: event.target.value })
                }
              />
            </label>
          </div>
          <label>
            <input
              type="checkbox"
              checked={form.dateFlexible}
              onChange={(event) =>
                setForm({ ...form, dateFlexible: event.target.checked })
              }
            />{" "}
            My event date is flexible
          </label>
          <label>
            AV requirements (optional)
            <textarea
              maxLength={1000}
              value={form.avRequirements}
              onChange={(event) =>
                setForm({ ...form, avRequirements: event.target.value })
              }
            />
          </label>
          <label>
            Additional notes (optional)
            <textarea
              maxLength={3000}
              value={form.notes}
              onChange={(event) =>
                setForm({ ...form, notes: event.target.value })
              }
            />
          </label>
          <fieldset className="event-brief-venue-picker">
            <legend>Shortlist venues (choose 1–3)</legend>
            {venues.length === 0 ? (
              <p>No published venues are currently available.</p>
            ) : (
              venues.map((venue) => (
                <label key={venue.id}>
                  <input
                    type="checkbox"
                    checked={selectedVenueIds.has(venue.id)}
                    onChange={() => toggleVenue(venue.id)}
                    disabled={
                      !selectedVenueIds.has(venue.id) &&
                      form.shortlistedVenueIds.length >= 3
                    }
                  />{" "}
                  {venue.name} · {venue.city}
                  {venue.indicativeRateInr === null ? " · Rate on request" : ""}
                </label>
              ))
            )}
            {form.shortlistedVenueIds
              .filter((id) => !venues.some((venue) => venue.id === id))
              .map((id) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked
                    onChange={() => toggleVenue(id)}
                  />
                  Selected venue is unavailable; remove it to continue
                </label>
              ))}
            {venueTotalPages > 1 && (
              <div className="event-brief-actions" aria-label="Venue pages">
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={venuePage <= 1 || loading}
                  onClick={() => setVenuePage((page) => page - 1)}
                >
                  Previous venues
                </button>
                <span>
                  Page {venuePage} of {venueTotalPages}
                </span>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={venuePage >= venueTotalPages || loading}
                  onClick={() => setVenuePage((page) => page + 1)}
                >
                  Next venues
                </button>
              </div>
            )}
          </fieldset>
          <div className="event-brief-actions">
            <button
              className="button button-secondary"
              type="submit"
              disabled={saving}
            >
              {saving ? "Saving…" : "Save draft"}
            </button>
            <button
              className="button"
              type="button"
              disabled={saving}
              onClick={() => void save(true)}
            >
              {saving ? "Submitting…" : "Submit to Evently"}
            </button>
            {editingId && (
              <button
                className="text-link"
                type="button"
                disabled={saving}
                onClick={() => {
                  setEditingId(null);
                  setForm(emptyForm);
                  setMessage("");
                }}
              >
                New brief
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
