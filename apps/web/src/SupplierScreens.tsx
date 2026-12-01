import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  supplierGallerySchema,
  supplierPromotionsSchema,
  type SupplierBriefItem,
  type SupplierProfilePreview,
  type VenueClaimDto,
} from "@evently/shared";
import type { CurrentUser } from "./auth-api.js";
import {
  ProviderApiError,
  providerGet,
  providerListingGet,
  providerListingMutation,
  providerMutation,
} from "./provider-api.js";
import { getVenue, listVenues, VenueApiError } from "./venues-api.js";

type VenueChoice = { id: string; name: string; city: string };
type BriefPage = {
  items: SupplierBriefItem[];
  pagination: { page: number; pageSize: number; total: number };
};

function errorText(error: unknown): string {
  return error instanceof ProviderApiError || error instanceof VenueApiError
    ? error.message
    : "The request could not be completed. Please try again.";
}

function SupplierGalleryImage({
  imageUrl,
  altText,
}: {
  imageUrl: string;
  altText: string;
}) {
  const [unavailable, setUnavailable] = useState(false);
  if (unavailable) {
    return (
      <div
        className="supplier-gallery-placeholder"
        role="img"
        aria-label={`Image unavailable: ${altText}`}
      >
        Image unavailable
      </div>
    );
  }
  return (
    <img src={imageUrl} alt={altText} onError={() => setUnavailable(true)} />
  );
}

export function SupplierPortalScreen({ user }: { user: CurrentUser | null }) {
  const [claims, setClaims] = useState<VenueClaimDto[]>([]);
  const [venues, setVenues] = useState<VenueChoice[]>([]);
  const [venueSearch, setVenueSearch] = useState("");
  const [venueQuery, setVenueQuery] = useState("");
  const [venuePage, setVenuePage] = useState(1);
  const [venueTotalPages, setVenueTotalPages] = useState(1);
  const [loadedVenueKey, setLoadedVenueKey] = useState("");
  const [venueError, setVenueError] = useState("");
  const [briefs, setBriefs] = useState<SupplierBriefItem[]>([]);
  const [preview, setPreview] = useState<SupplierProfilePreview | null>(null);
  const [selectedVenue, setSelectedVenue] = useState(
    new URLSearchParams(window.location.search).get("venueId") ?? "",
  );
  const preselectedVenueId = useRef(selectedVenue);
  const [businessRole, setBusinessRole] = useState("");
  const [gallery, setGallery] = useState<
    SupplierProfilePreview["profile"]["gallery"]
  >([]);
  const [promotions, setPromotions] = useState<
    SupplierProfilePreview["profile"]["promotions"]
  >([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const venueRequestKey = `${venuePage}:${venueQuery}`;
  const venuesLoading =
    user?.role === "professional" && loadedVenueKey !== venueRequestKey;

  useEffect(() => {
    if (!user || user.role !== "professional") return;
    let active = true;
    void Promise.all([
      providerGet<{ venues: VenueClaimDto[] }>("/api/v1/providers/me/venues"),
      providerGet<BriefPage>(
        "/api/v1/providers/me/event-briefs?page=1&pageSize=20",
      ),
      providerGet<{ preview: SupplierProfilePreview }>(
        "/api/v1/providers/me/preview",
      ),
    ])
      .then(([claimResult, briefResult, previewResult]) => {
        if (!active) return;
        setClaims(claimResult.venues);
        setBriefs(briefResult.items);
        setPreview(previewResult.preview);
        setGallery(previewResult.preview.profile.gallery);
        setPromotions(previewResult.preview.profile.promotions);
        setError("");
      })
      .catch((reason: unknown) => {
        if (active) setError(errorText(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision, user]);

  useEffect(() => {
    if (!user || user.role !== "professional") return;
    let active = true;
    const controller = new AbortController();
    const query = new URLSearchParams({
      page: String(venuePage),
      pageSize: "50",
    });
    if (venueQuery) query.set("q", venueQuery);
    void listVenues(query, controller.signal)
      .then(async (result) => {
        const options: VenueChoice[] = result.items.map(
          ({ id, name, city }) => ({ id, name, city }),
        );
        let linkedVenueUnavailable = false;
        const linkedVenueId = preselectedVenueId.current;
        if (
          linkedVenueId &&
          !options.some((venue) => venue.id === linkedVenueId)
        ) {
          try {
            const detail = await getVenue(linkedVenueId, controller.signal);
            options.unshift({
              id: detail.id,
              name: detail.name,
              city: detail.city,
            });
          } catch (reason) {
            if (reason instanceof VenueApiError && reason.status === 404) {
              linkedVenueUnavailable = true;
            } else {
              throw reason;
            }
          }
        }
        if (!active) return;
        setVenues(options);
        setVenueTotalPages(result.totalPages);
        if (linkedVenueUnavailable) {
          setSelectedVenue("");
          setVenueError(
            "The linked venue is no longer published. Choose a current venue to claim.",
          );
        } else {
          setVenueError("");
        }
      })
      .catch((reason: unknown) => {
        if (active && !controller.signal.aborted) {
          setVenueError(errorText(reason));
        }
      })
      .finally(() => {
        if (active && !controller.signal.aborted) {
          setLoadedVenueKey(venueRequestKey);
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [user, venuePage, venueQuery, venueRequestKey]);

  if (!user || user.role !== "professional") {
    return (
      <section className="supplier-screen">
        <h2>Supplier portal</h2>
        <p>
          Sign in with an active, approved professional account to manage venue
          claims and event enquiries.
        </p>
        <a
          className="button"
          href={`/login?returnTo=${encodeURIComponent("/supplier")}`}
        >
          Sign in as a professional
        </a>
      </section>
    );
  }

  async function claimVenue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await providerMutation(
        "POST",
        `/api/v1/venues/${encodeURIComponent(selectedVenue)}/claim`,
        { businessRole },
      );
      setMessage(
        "Claim request submitted. Demo venues may be approved immediately; other claims remain pending review.",
      );
      setBusinessRole("");
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  }

  async function saveProfile() {
    setSaving(true);
    setError("");
    setMessage("");
    const galleryResult = supplierGallerySchema.safeParse(gallery);
    const promotionResult = supplierPromotionsSchema.safeParse(promotions);
    if (!galleryResult.success || !promotionResult.success) {
      setError(
        "Check gallery image URLs, alt text, promotion dates, and required fields.",
      );
      setSaving(false);
      return;
    }
    try {
      await providerMutation("PATCH", "/api/v1/providers/me/profile", {
        supplierGallery: galleryResult.data,
        supplierPromotions: promotionResult.data,
      });
      setMessage("Supplier gallery and promotions saved.");
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  }

  async function publishProfile() {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await providerMutation(
        "POST",
        "/api/v1/professional/me/profile/publish",
        {},
      );
      setMessage("Your supplier profile is now public.");
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  }

  async function setReducedVisibility(
    listingId: string,
    visibility: "standard" | "reduced",
  ) {
    setSaving(true);
    setError("");
    try {
      const path = `/api/v1/professional/service-listings/${encodeURIComponent(listingId)}`;
      const current = await providerListingGet<{
        listing: { publicationStatus: "draft" | "published" };
      }>(path);
      await providerListingMutation(
        "PATCH",
        path,
        { visibility },
        {
          etag: current.etag ?? undefined,
          confirmPublishedEdit:
            current.data.listing.publicationStatus === "published",
        },
      );
      setMessage(`Listing visibility set to ${visibility}.`);
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  }

  async function respond(
    item: SupplierBriefItem,
    status: "quoted" | "declined",
    form: HTMLFormElement,
  ) {
    const amountField = form.elements.namedItem("quoteAmountInr");
    const noteField = form.elements.namedItem("responseNote");
    const quoteAmountInr =
      status === "quoted" && amountField instanceof HTMLInputElement
        ? Number(amountField.value)
        : null;
    const responseNote =
      noteField instanceof HTMLTextAreaElement ? noteField.value : "";
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await providerMutation(
        "POST",
        `/api/v1/providers/me/event-briefs/${item.eventBriefId}/venues/${item.venueId}/respond`,
        { status, quoteAmountInr, responseNote },
      );
      setMessage(
        status === "quoted"
          ? "Quotation sent to the planner."
          : "Decline sent to the planner.",
      );
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p role="status">Loading supplier workspace…</p>;

  return (
    <section className="supplier-screen">
      <h2>Supplier workspace</h2>
      <p>
        Manage claimed venues, respond to event briefs, and preview the
        information planners can see. No supplier price or availability is
        invented.
      </p>
      <p>
        <a href="/suppliers">Browse the public supplier directory</a>
      </p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="status">
          {message}
        </p>
      )}
      <button
        className="button button-secondary"
        type="button"
        onClick={() => setRevision((value) => value + 1)}
      >
        Refresh workspace
      </button>

      <section aria-labelledby="supplier-claims-title">
        <h3 id="supplier-claims-title">Claim a venue</h3>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setVenueError("");
            setVenuePage(1);
            setVenueQuery(venueSearch.trim());
          }}
        >
          <label>
            Search published venues
            <input
              maxLength={120}
              value={venueSearch}
              onChange={(event) => setVenueSearch(event.target.value)}
            />
          </label>
          <button
            className="button button-secondary"
            type="submit"
            disabled={venuesLoading}
          >
            Search venues
          </button>
        </form>
        {venueError && (
          <p role="alert" className="form-error">
            {venueError}
          </p>
        )}
        <form onSubmit={(event) => void claimVenue(event)}>
          <label>
            Published venue
            <select
              value={selectedVenue}
              onChange={(event) => {
                setSelectedVenue(event.target.value);
                setVenueError("");
              }}
              required
              disabled={venuesLoading}
            >
              <option value="">Choose a venue</option>
              {venues.map((venue) => (
                <option key={venue.id} value={venue.id}>
                  {venue.name} — {venue.city}
                </option>
              ))}
            </select>
          </label>
          <label>
            Your business role
            <input
              value={businessRole}
              onChange={(event) => setBusinessRole(event.target.value)}
              minLength={2}
              maxLength={120}
              required
            />
          </label>
          <button
            className="button"
            type="submit"
            disabled={saving || !selectedVenue}
          >
            {saving ? "Submitting…" : "Submit venue claim"}
          </button>
        </form>
        {venueTotalPages > 1 && (
          <div className="event-brief-actions" aria-label="Venue pages">
            <button
              className="button button-secondary"
              type="button"
              disabled={venuePage <= 1 || venuesLoading}
              onClick={() => setVenuePage((value) => value - 1)}
            >
              Previous venues
            </button>
            <span>
              Page {venuePage} of {venueTotalPages}
            </span>
            <button
              className="button button-secondary"
              type="button"
              disabled={venuePage >= venueTotalPages || venuesLoading}
              onClick={() => setVenuePage((value) => value + 1)}
            >
              Next venues
            </button>
          </div>
        )}
        {claims.length === 0 ? (
          <p>No venue claims yet.</p>
        ) : (
          <ul>
            {claims.map((claim) => (
              <li key={claim.id}>
                {claim.venueName} · {claim.city} ·{" "}
                <strong>{claim.status}</strong>
              </li>
            ))}
          </ul>
        )}
        <p className="muted">
          Only catalog entries explicitly marked as sample data can be
          auto-approved. Other claims stay pending until reviewed.
        </p>
      </section>

      <section aria-labelledby="supplier-briefs-title">
        <h3 id="supplier-briefs-title">Event brief quote desk</h3>
        {briefs.length === 0 ? (
          <p>
            No submitted briefs are available for your approved venue claims.
          </p>
        ) : (
          briefs.map((item) => (
            <article
              className="supplier-brief-card"
              key={`${item.eventBriefId}:${item.venueId}`}
            >
              <h4>{item.brief.title}</h4>
              <p>
                {item.venueName}, {item.city} · {item.brief.eventDate} (
                {item.brief.timezone}) · {item.brief.expectedGuests} guests
              </p>
              <dl>
                <dt>Segment</dt>
                <dd>{item.brief.segment}</dd>
                <dt>Rooms</dt>
                <dd>
                  {item.brief.guestRoomsNeeded ?? "Not specified"}
                  {item.brief.roomNights
                    ? ` for ${item.brief.roomNights} nights`
                    : ""}
                </dd>
                <dt>Budget</dt>
                <dd>
                  {item.brief.budgetInr === null
                    ? "Not specified"
                    : `₹${item.brief.budgetInr.toLocaleString("en-IN")}`}
                </dd>
              </dl>
              {item.brief.cateringPreference && (
                <p>Catering: {item.brief.cateringPreference}</p>
              )}
              {item.brief.avRequirements && (
                <p>AV: {item.brief.avRequirements}</p>
              )}
              {item.status === "quoted" && (
                <p>
                  Current quote: ₹{item.quoteAmountInr?.toLocaleString("en-IN")}
                  ; {item.responseNote}
                </p>
              )}
              {item.status === "declined" && (
                <p>Declined: {item.responseNote}</p>
              )}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void respond(item, "quoted", event.currentTarget);
                }}
              >
                <label>
                  Quotation amount in INR
                  <input
                    name="quoteAmountInr"
                    type="number"
                    min="1"
                    max="100000000"
                    step="1"
                    defaultValue={item.quoteAmountInr ?? ""}
                    required
                  />
                </label>
                <label>
                  Response note
                  <textarea
                    name="responseNote"
                    minLength={1}
                    maxLength={2000}
                    defaultValue={item.responseNote ?? ""}
                    required
                  />
                </label>
                <button className="button" disabled={saving}>
                  {saving
                    ? "Sending…"
                    : item.status === "quoted"
                      ? "Update quotation"
                      : "Send quotation"}
                </button>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={saving}
                  onClick={(event) => {
                    const form = event.currentTarget.form;
                    if (form) void respond(item, "declined", form);
                  }}
                >
                  Decline brief
                </button>
              </form>
            </article>
          ))
        )}
        <p className="muted">
          Only brief specifications needed to prepare a quote are shown.
          Customer contact details and private notes are not exposed.
        </p>
      </section>

      <section aria-labelledby="supplier-content-title">
        <h3 id="supplier-content-title">Gallery and offers</h3>
        <p>
          Use HTTPS image URLs you are authorized to publish. Offer prices are
          explicitly indicative and must be confirmed directly.
        </p>
        <fieldset>
          <legend>Gallery items</legend>
          {gallery.map((item, index) => (
            <div
              className="supplier-editor-row"
              key={`${item.imageUrl}:${index}`}
            >
              <label>
                Image URL
                <input
                  type="url"
                  value={item.imageUrl}
                  onChange={(event) =>
                    setGallery((current) =>
                      current.map((value, itemIndex) =>
                        itemIndex === index
                          ? { ...value, imageUrl: event.target.value }
                          : value,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Caption
                <input
                  value={item.caption}
                  maxLength={180}
                  onChange={(event) =>
                    setGallery((current) =>
                      current.map((value, itemIndex) =>
                        itemIndex === index
                          ? { ...value, caption: event.target.value }
                          : value,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Alt text
                <input
                  value={item.altText}
                  maxLength={240}
                  onChange={(event) =>
                    setGallery((current) =>
                      current.map((value, itemIndex) =>
                        itemIndex === index
                          ? { ...value, altText: event.target.value }
                          : value,
                      ),
                    )
                  }
                />
              </label>
              <button
                className="button button-secondary"
                type="button"
                onClick={() =>
                  setGallery((current) =>
                    current
                      .filter((_, itemIndex) => itemIndex !== index)
                      .map((value, itemIndex) => ({
                        ...value,
                        sortOrder: itemIndex,
                      })),
                  )
                }
              >
                Remove image
              </button>
            </div>
          ))}
          <button
            className="button button-secondary"
            type="button"
            disabled={gallery.length >= 12}
            onClick={() =>
              setGallery((current) => [
                ...current,
                {
                  imageUrl: "",
                  caption: "",
                  altText: "",
                  sortOrder: current.length,
                },
              ])
            }
          >
            Add gallery image
          </button>
        </fieldset>
        <fieldset>
          <legend>Corporate and social offers</legend>
          {promotions.map((item, index) => (
            <div className="supplier-editor-row" key={`${item.title}:${index}`}>
              <label>
                Offer title
                <input
                  value={item.title}
                  maxLength={120}
                  onChange={(event) =>
                    setPromotions((current) =>
                      current.map((value, itemIndex) =>
                        itemIndex === index
                          ? { ...value, title: event.target.value }
                          : value,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Segment
                <select
                  value={item.segment}
                  onChange={(event) =>
                    setPromotions((current) =>
                      current.map((value, itemIndex) =>
                        itemIndex === index
                          ? {
                              ...value,
                              segment: event.target.value as
                                "corporate" | "social" | "both",
                            }
                          : value,
                      ),
                    )
                  }
                >
                  <option value="corporate">Corporate</option>
                  <option value="social">Social</option>
                  <option value="both">Both</option>
                </select>
              </label>
              <label>
                Summary
                <textarea
                  value={item.summary}
                  maxLength={600}
                  onChange={(event) =>
                    setPromotions((current) =>
                      current.map((value, itemIndex) =>
                        itemIndex === index
                          ? { ...value, summary: event.target.value }
                          : value,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Indicative starting INR
                <input
                  type="number"
                  min="1"
                  max="100000000"
                  value={item.startingInr ?? ""}
                  onChange={(event) =>
                    setPromotions((current) =>
                      current.map((value, itemIndex) =>
                        itemIndex === index
                          ? {
                              ...value,
                              startingInr: event.target.value
                                ? Number(event.target.value)
                                : null,
                            }
                          : value,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Starts on
                <input
                  type="date"
                  value={item.startsOn ?? ""}
                  onChange={(event) =>
                    setPromotions((current) =>
                      current.map((value, itemIndex) =>
                        itemIndex === index
                          ? { ...value, startsOn: event.target.value || null }
                          : value,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Ends on
                <input
                  type="date"
                  value={item.endsOn ?? ""}
                  onChange={(event) =>
                    setPromotions((current) =>
                      current.map((value, itemIndex) =>
                        itemIndex === index
                          ? { ...value, endsOn: event.target.value || null }
                          : value,
                      ),
                    )
                  }
                />
              </label>
              <p className="muted">
                Indicative offer — confirm directly with supplier
              </p>
              <button
                className="button button-secondary"
                type="button"
                onClick={() =>
                  setPromotions((current) =>
                    current.filter((_, itemIndex) => itemIndex !== index),
                  )
                }
              >
                Remove offer
              </button>
            </div>
          ))}
          <button
            className="button button-secondary"
            type="button"
            disabled={promotions.length >= 20}
            onClick={() =>
              setPromotions((current) => [
                ...current,
                {
                  title: "",
                  segment: "corporate",
                  startsOn: null,
                  endsOn: null,
                  summary: "",
                  startingInr: null,
                  label: "Indicative offer — confirm directly with supplier",
                },
              ])
            }
          >
            Add offer
          </button>
        </fieldset>
        <button
          className="button"
          type="button"
          disabled={saving}
          onClick={() => void saveProfile()}
        >
          {saving ? "Saving…" : "Save gallery and offers"}
        </button>
      </section>

      <section aria-labelledby="supplier-listings-title">
        <h3 id="supplier-listings-title">Listing visibility and profile</h3>
        {preview?.listings.map((listing) => (
          <p className="supplier-visibility-row" key={listing.id}>
            {listing.title} · {listing.publicationStatus} · {listing.visibility}
            <button
              className="button button-secondary"
              type="button"
              disabled={saving}
              onClick={() =>
                void setReducedVisibility(
                  listing.id,
                  listing.visibility === "standard" ? "reduced" : "standard",
                )
              }
            >
              {listing.visibility === "standard"
                ? "Reduce discovery visibility"
                : "Restore standard visibility"}
            </button>
          </p>
        ))}
        <button
          className="button"
          type="button"
          disabled={saving}
          onClick={() => void publishProfile()}
        >
          Publish professional profile
        </button>
        {preview?.profile.status === "published" && (
          <p>
            <a href={`/suppliers/${encodeURIComponent(preview.profile.slug)}`}>
              Open live supplier profile
            </a>
          </p>
        )}
        <button
          className="button button-secondary"
          type="button"
          onClick={() => setDialogOpen(true)}
        >
          Preview planner view
        </button>
      </section>

      {dialogOpen && preview && (
        <div className="supplier-preview-backdrop">
          <section
            className="supplier-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="supplier-preview-title"
          >
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setDialogOpen(false)}
            >
              Close preview
            </button>
            <h3 id="supplier-preview-title">Planner preview</h3>
            <h4>{preview.profile.displayName}</h4>
            <p>{preview.profile.headline}</p>
            <p>{preview.profile.bio}</p>
            <p>
              {preview.profile.city}
              {preview.profile.region ? `, ${preview.profile.region}` : ""}
            </p>
            {preview.profile.gallery.map((image) => (
              <figure key={image.imageUrl}>
                <SupplierGalleryImage
                  imageUrl={image.imageUrl}
                  altText={image.altText}
                />
                <figcaption>{image.caption}</figcaption>
              </figure>
            ))}
            {preview.profile.promotions.map((offer) => (
              <article key={offer.title}>
                <h4>{offer.title}</h4>
                <p>{offer.summary}</p>
                {offer.startingInr !== null && (
                  <p>
                    Indicative starting amount: ₹
                    {offer.startingInr.toLocaleString("en-IN")}
                  </p>
                )}
                <p>{offer.label}</p>
              </article>
            ))}
            <ul>
              {preview.listings.map((listing) => (
                <li key={listing.id}>
                  {listing.title} · {listing.visibility} ·{" "}
                  {listing.priceAmountPaise === null
                    ? "Request a quote"
                    : `₹${(listing.priceAmountPaise / 100).toLocaleString("en-IN")}`}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </section>
  );
}

export function SupplierDirectoryScreen() {
  const [profiles, setProfiles] = useState<SupplierProfilePreview[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    void providerGet<{ items: SupplierProfilePreview[] }>(
      "/api/v1/suppliers?page=1&pageSize=30",
    )
      .then((result) => {
        if (active) setProfiles(result.items);
      })
      .catch((reason: unknown) => {
        if (active) setError(errorText(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="supplier-screen">
      <h2>Discover suppliers</h2>
      <p>Public profiles and listings published by approved professionals.</p>
      <p>
        <a href="/supplier">Supplier portal</a>
      </p>
      {loading ? (
        <p role="status">Loading suppliers…</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : profiles.length === 0 ? (
        <p>No published supplier profiles are available yet.</p>
      ) : (
        <div className="supplier-directory-grid">
          {profiles.map(({ profile }) => (
            <article className="supplier-brief-card" key={profile.slug}>
              {profile.isSample && (
                <p className="venue-sample-label">
                  Sample supplier — demonstration only
                </p>
              )}
              <h3>
                <a href={`/suppliers/${encodeURIComponent(profile.slug)}`}>
                  {profile.displayName}
                </a>
              </h3>
              <p>{profile.headline ?? profile.city}</p>
              <p>
                {profile.city}
                {profile.region ? `, ${profile.region}` : ""}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function PublicSupplierProfileScreen({ slug }: { slug: string }) {
  const [profile, setProfile] = useState<SupplierProfilePreview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    void providerGet<{ profile: SupplierProfilePreview }>(
      `/api/v1/suppliers/${encodeURIComponent(slug)}`,
    )
      .then((result) => {
        if (active) setProfile(result.profile);
      })
      .catch((reason: unknown) => {
        if (active) setError(errorText(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);
  if (loading) return <p role="status">Loading supplier profile…</p>;
  if (error || !profile)
    return (
      <section role="alert">
        <h2>Supplier profile unavailable</h2>
        <p>{error || "This supplier profile could not be found."}</p>
        <a href="/suppliers">Browse suppliers</a>
      </section>
    );
  return (
    <section className="supplier-screen">
      <a href="/suppliers">All suppliers</a>
      {profile.profile.isSample && (
        <p className="venue-sample-label">
          Sample supplier — demonstration only
        </p>
      )}
      <h2>{profile.profile.displayName}</h2>
      <p>{profile.profile.headline}</p>
      <p>{profile.profile.bio}</p>
      <p>
        {profile.profile.city}
        {profile.profile.region ? `, ${profile.profile.region}` : ""}
      </p>
      <div>
        {profile.profile.gallery.map((image) => (
          <figure key={image.imageUrl}>
            <SupplierGalleryImage
              imageUrl={image.imageUrl}
              altText={image.altText}
            />
            <figcaption>{image.caption}</figcaption>
          </figure>
        ))}
      </div>
      <div>
        {profile.profile.promotions.map((offer) => (
          <article className="supplier-brief-card" key={offer.title}>
            <h3>{offer.title}</h3>
            <p>{offer.summary}</p>
            {offer.startingInr !== null && (
              <p>
                Indicative starting amount: ₹
                {offer.startingInr.toLocaleString("en-IN")}
              </p>
            )}
            <p>{offer.label}</p>
          </article>
        ))}
      </div>
      <h3>Published services</h3>
      {profile.listings.length === 0 ? (
        <p>No published services yet.</p>
      ) : (
        <ul>
          {profile.listings.map((listing) => (
            <li key={listing.id}>
              {listing.isSample && (
                <span className="venue-sample-label">
                  Sample listing — demonstration only; not bookable
                </span>
              )}{" "}
              <a href={`/services/${listing.id}`}>{listing.title}</a> ·{" "}
              {listing.visibility === "reduced"
                ? "Limited discovery"
                : "Standard visibility"}{" "}
              ·{" "}
              {listing.priceAmountPaise === null
                ? "Request a quote"
                : `₹${(listing.priceAmountPaise / 100).toLocaleString("en-IN")}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
