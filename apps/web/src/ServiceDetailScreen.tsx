import { useEffect, useState } from "react";
import {
  serviceCategories,
  type PublicServiceListingDetailDto,
} from "@evently/shared";
import {
  fetchPublicServiceListing,
  PublicServiceListingApiError,
} from "./public-service-listings-api.js";
import type { CurrentUser } from "./auth-api.js";
import { BookingRequestForm } from "./BookingScreens.js";
import { ReportReviewControl } from "./TrustScreens.js";

type DetailRequestState =
  | { key: string; status: "loading" }
  | { key: string; status: "error"; error: string }
  | { key: string; status: "success"; listing: PublicServiceListingDetailDto };

const categoryNames = new Map(
  serviceCategories.map(({ slug, name }) => [slug, name]),
);

function priceText(listing: PublicServiceListingDetailDto): string {
  if (listing.pricingMethod === "quote_only") {
    return "Request a quote";
  }
  if (listing.priceAmountPaise === null) {
    return "Price unavailable";
  }
  const amount = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(listing.priceAmountPaise / 100);
  return listing.pricingMethod === "starting_at"
    ? `Starting at ${amount}`
    : amount;
}

function detailErrorMessage(error: unknown): string {
  if (error instanceof PublicServiceListingApiError) {
    if (error.status === 400) return "This service link is invalid.";
    if (error.status === 404) {
      return "This service is no longer available. It may have been unpublished or removed.";
    }
  }
  return error instanceof Error
    ? error.message
    : "The service details could not be loaded. Please try again.";
}

export function ServiceDetailScreen({
  listingId,
  user = null,
  userLoading = false,
}: {
  listingId: string;
  user?: CurrentUser | null;
  userLoading?: boolean;
}) {
  const [revision, setRevision] = useState(0);
  const [requestFormOpen, setRequestFormOpen] = useState(
    () =>
      new URLSearchParams(window.location.search).get("requestBooking") === "1",
  );
  const requestKey = JSON.stringify([listingId, revision]);
  const [requestState, setRequestState] = useState<DetailRequestState>(() => ({
    key: requestKey,
    status: "loading",
  }));
  const visibleRequestState: DetailRequestState =
    requestState.key === requestKey
      ? requestState
      : { key: requestKey, status: "loading" };
  const loading = visibleRequestState.status === "loading";
  const error =
    visibleRequestState.status === "error" ? visibleRequestState.error : "";
  const listing =
    visibleRequestState.status === "success"
      ? visibleRequestState.listing
      : null;

  function closeRequestForm(): void {
    setRequestFormOpen(false);
    const query = new URLSearchParams(window.location.search);
    query.delete("requestBooking");
    const search = query.toString();
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}${search ? `?${search}` : ""}`,
    );
  }

  useEffect(() => {
    const controller = new AbortController();
    void fetchPublicServiceListing(listingId, controller.signal)
      .then(({ listing: result }) => {
        if (!controller.signal.aborted) {
          setRequestState({
            key: requestKey,
            status: "success",
            listing: result,
          });
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setRequestState({
            key: requestKey,
            status: "error",
            error: detailErrorMessage(reason),
          });
        }
      });
    return () => controller.abort();
  }, [listingId, requestKey]);

  return (
    <section
      className="public-service-detail"
      aria-label="Public service details"
      aria-busy={loading}
    >
      <a className="text-link" href={`/services${window.location.search}`}>
        Back to service listings
      </a>
      {loading && (
        <p className="muted" role="status" aria-live="polite">
          Loading service details…
        </p>
      )}
      {!loading && error && (
        <div className="service-empty-state" role="alert">
          <h2>Service details unavailable</h2>
          <p>{error}</p>
          {!(
            error.startsWith("This service link is invalid") ||
            error.startsWith("This service is no longer available")
          ) && (
            <button
              className="button button-secondary"
              onClick={() => setRevision((value) => value + 1)}
              type="button"
            >
              Retry
            </button>
          )}
        </div>
      )}
      {!loading && !error && listing && (
        <article className="public-service-detail-card">
          <p className="eyebrow">
            {categoryNames.get(listing.category.slug) ?? listing.category.name}
          </p>
          {listing.isSample && (
            <p className="venue-sample-label">
              Sample listing — demonstration only; not bookable
            </p>
          )}
          <h2 id="service-detail-title">{listing.title}</h2>
          <p className="public-service-location">
            {listing.city}
            {listing.region ? `, ${listing.region}` : ""}
          </p>
          <p className="public-service-provider">
            Service provider: {listing.provider.displayName}
          </p>
          {listing.provider.headline && (
            <p className="muted">{listing.provider.headline}</p>
          )}
          <p className="public-review-summary">
            {listing.provider.reviewSummary.reviewCount === 0
              ? "Provider has no reviews yet"
              : `Provider: ${listing.provider.reviewSummary.averageRating?.toFixed(1)} out of 5 · ${listing.provider.reviewSummary.reviewCount} ${listing.provider.reviewSummary.reviewCount === 1 ? "review" : "reviews"}`}
          </p>
          <p className="public-service-detail-description">
            {listing.description}
          </p>
          <p className="public-service-price">{priceText(listing)}</p>
          <p className="public-review-summary">
            {listing.reviewSummary.reviewCount === 0
              ? "No reviews yet"
              : `${listing.reviewSummary.averageRating?.toFixed(1)} out of 5 · ${listing.reviewSummary.reviewCount} ${listing.reviewSummary.reviewCount === 1 ? "review" : "reviews"}`}
          </p>
          <p className="muted">
            Service provider:{" "}
            {listing.provider.reviewSummary.reviewCount === 0
              ? "No reviews yet"
              : `${listing.provider.reviewSummary.averageRating?.toFixed(1)} out of 5 from ${listing.provider.reviewSummary.reviewCount} ${listing.provider.reviewSummary.reviewCount === 1 ? "review" : "reviews"}`}
          </p>
          <section aria-label="Verified reviews" className="public-reviews">
            <h3>Reviews from completed bookings</h3>
            {listing.reviews.length === 0 ? (
              <p className="muted">No published reviews yet.</p>
            ) : (
              <ul>
                {listing.reviews.map((review) => (
                  <li key={review.id}>
                    <p>
                      <strong>{review.rating} out of 5</strong> · Verified
                      booking
                    </p>
                    {review.comment && <p>{review.comment}</p>}
                    <time dateTime={review.createdAt}>
                      {new Date(review.createdAt).toLocaleDateString()}
                    </time>
                    <ReportReviewControl
                      user={user}
                      targetType="review"
                      targetId={review.id}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <ReportReviewControl
            user={user}
            targetType="service_listing"
            targetId={listing.id}
          />
          {userLoading ? (
            <p className="muted" role="status">
              Checking your account…
            </p>
          ) : listing.isSample ? (
            <p className="muted">
              Sample listings cannot receive booking requests.
            </p>
          ) : user?.role === "customer" ? (
            <button
              className="button"
              onClick={() => setRequestFormOpen((open) => !open)}
              type="button"
            >
              {requestFormOpen ? "Close request form" : "Request booking"}
            </button>
          ) : user ? (
            <p className="muted">
              Booking requests are available to customer accounts.
            </p>
          ) : (
            <a
              className="button"
              href={`/login?returnTo=${encodeURIComponent(`${window.location.pathname}?requestBooking=1`)}`}
            >
              Sign in to request this service
            </a>
          )}
        </article>
      )}
      {!loading &&
        !error &&
        listing &&
        !listing.isSample &&
        requestFormOpen && (
          <BookingRequestForm
            key={listing.id}
            customer={user}
            listingId={listing.id}
            onClose={closeRequestForm}
          />
        )}
    </section>
  );
}
