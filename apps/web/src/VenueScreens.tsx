import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  compareVenues,
  getVenue,
  listHalls,
  listVenueCities,
  listVenues,
} from "./venues-api.js";
import type {
  PublicHallListResponse,
  PublicVenueCitiesResponse,
  PublicVenueDetail,
  PublicVenueListResponse,
} from "@evently/shared";
import { SharePlanLauncher } from "./SharePlanModal.js";
import {
  formatVenueIqINR,
  formatVenueIqNumber,
  venueIqCategoryValues,
  venueIqFeetToMeters,
} from "@evently/shared";

const categoryLabels: Record<(typeof venueIqCategoryValues)[number], string> = {
  five_star: "Five star",
  four_star: "Four star",
  business_hotel: "Business hotel",
  resort: "Resort",
};

function useRequest<T>(
  load: (signal: AbortSignal) => Promise<T>,
  key: string,
  enabled = true,
) {
  const [result, setResult] = useState<{
    key: string;
    attempt: number;
    value: T;
  }>();
  const [failure, setFailure] = useState<{
    key: string;
    attempt: number;
    message: string;
  }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let active = true;
    void load(controller.signal)
      .then((value) => {
        if (active) setResult({ key, attempt: retry, value });
      })
      .catch((reason: unknown) => {
        if (
          active &&
          !(reason instanceof DOMException && reason.name === "AbortError")
        ) {
          setFailure({
            key,
            attempt: retry,
            message:
              reason instanceof Error
                ? reason.message
                : "Unable to load this information.",
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [enabled, key, load, retry]);
  return {
    value:
      result?.key === key && result.attempt === retry
        ? result.value
        : undefined,
    loading:
      enabled &&
      !(result?.key === key && result.attempt === retry) &&
      !(failure?.key === key && failure.attempt === retry),
    error:
      failure?.key === key && failure.attempt === retry ? failure.message : "",
    retry: () => setRetry((value) => value + 1),
  };
}

function queryFromLocation(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}

function navigateQuery(query: URLSearchParams) {
  const suffix = query.size ? `?${query.toString()}` : "";
  window.location.assign(`${window.location.pathname}${suffix}`);
}

function eventBriefHref(values: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && String(value).trim() !== "") {
      query.set(key, String(value));
    }
  }
  return `/event-briefs?${query.toString()}`;
}

function pageNumbers(page: number, totalPages: number) {
  return Array.from({ length: totalPages }, (_, index) => index + 1).filter(
    (value) => Math.abs(value - page) <= 2,
  );
}

function Pagination({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav className="venue-pagination" aria-label="Results pages">
      <button
        type="button"
        className="button button-secondary"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </button>
      {pageNumbers(page, totalPages).map((value) => (
        <button
          key={value}
          type="button"
          className="button button-secondary"
          aria-current={value === page ? "page" : undefined}
          onClick={() => onPage(value)}
        >
          {value}
        </button>
      ))}
      <button
        type="button"
        className="button button-secondary"
        disabled={page >= totalPages}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

function VenueCard({
  venue,
  selected,
  onCompare,
}: {
  venue: PublicVenueListResponse["items"][number];
  selected: boolean;
  onCompare: () => void;
}) {
  return (
    <article className="venue-card">
      {venue.photoUrl ? (
        <img src={venue.photoUrl} alt="" loading="lazy" />
      ) : (
        <div className="venue-photo-placeholder" aria-hidden="true">
          Venue image unavailable
        </div>
      )}
      <div className="venue-card-content">
        <p className="eyebrow">{venue.category.replaceAll("_", " ")}</p>
        {venue.isSample && (
          <p className="venue-sample-label">
            Sample listing — fictional, for demonstration
          </p>
        )}
        <h2>
          <a href={`/venues/${encodeURIComponent(venue.id)}`}>{venue.name}</a>
        </h2>
        <p>
          {venue.area ? `${venue.area}, ` : ""}
          {venue.city}
        </p>
        <p>
          {venue.guestRooms === null
            ? "No on-site guest rooms"
            : `${formatVenueIqNumber(venue.guestRooms)} guest rooms`}
        </p>
        {venue.adjacentHotelRooms !== null && (
          <p>
            {formatVenueIqNumber(venue.adjacentHotelRooms)} rooms at an adjacent
            hotel
          </p>
        )}
        <p>
          {venue.eventCapacity.value === null
            ? "Capacity on request"
            : `${formatVenueIqNumber(venue.eventCapacity.value)} venue-total capacity (${venue.eventCapacity.status})`}
        </p>
        <p>
          {venue.indicativeRateInr === null
            ? "Rate on request"
            : `${formatVenueIqINR(venue.indicativeRateInr)} indicative`}
        </p>
        {venue.venueSummary && <p>{venue.venueSummary}</p>}
        <p className="venue-disclaimer">
          Indicative information. Confirm all specifications and pricing with
          the venue.
        </p>
        <a
          className="button button-secondary"
          href={eventBriefHref({ venueId: venue.id, city: venue.city })}
        >
          Add to event brief
        </a>
        <label className="venue-compare-toggle">
          <input type="checkbox" checked={selected} onChange={onCompare} /> Add
          to comparison
        </label>
      </div>
    </article>
  );
}

export function PlanningHubScreen() {
  return (
    <div className="venue-screen">
      <p className="eyebrow">VenueIQ planning</p>
      <h2>Plan a venue-led event</h2>
      <p>
        Browse venue and hall information from the current catalog. Listings may
        be incomplete or indicative; verify details directly with each venue.
      </p>
      <div className="venue-hub-grid">
        <a className="venue-hub-card" href="/venues">
          <h3>Find venues</h3>
          <p>
            Filter the current venue catalog by city, capacity, rooms and
            indicative rate.
          </p>
        </a>
        <a className="venue-hub-card" href="/halls">
          <h3>Find halls</h3>
          <p>
            Search non-duplicate hall records by seating capacity and
            dimensions.
          </p>
        </a>
        <a className="venue-hub-card" href="/compare">
          <h3>Compare venues</h3>
          <p>Review two or three venues side by side.</p>
        </a>
      </div>
      <section
        className="venue-future-tools"
        aria-labelledby="planning-tools-title"
      >
        <h3 id="planning-tools-title">More planning tools</h3>
        <p>
          Use transparent planning assumptions to build an indicative event
          budget or group travel plan.
        </p>
        <ul>
          <li>
            <a href="/tools/cost-estimator">Cost estimator</a>
          </li>
          <li>
            <a href="/tools/travel">Travel planning</a>
          </li>
          <li>
            <a href="/event-briefs">Manage event briefs and supplier quotes</a>{" "}
            — save requirements and review responses from claimed venues.
          </li>
          <li>
            <a href="/suppliers">Discover public suppliers</a> — or open the
            supplier workspace to manage a professional account.
          </li>
        </ul>
      </section>
    </div>
  );
}

export function VenueDiscoveryScreen() {
  const [searchText, setSearchText] = useState(
    () => queryFromLocation().get("q") ?? "",
  );
  const [destination, setDestination] = useState(
    () => queryFromLocation().get("city") ?? "",
  );
  const [guestMinimum, setGuestMinimum] = useState(
    () => queryFromLocation().get("minCapacity") ?? "",
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [compareNotice, setCompareNotice] = useState("");
  const rawQuery = useMemo(() => queryFromLocation(), []);
  const key = rawQuery.toString();
  const loadVenues = useCallback(
    (signal: AbortSignal) => listVenues(new URLSearchParams(key), signal),
    [key],
  );
  const request = useRequest(loadVenues, key);
  const loadCities = useCallback(
    (signal: AbortSignal) => listVenueCities(signal),
    [],
  );
  const cities = useRequest(loadCities, "venue-cities");
  const data = request.value;
  const start =
    data && data.total > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const end = data ? Math.min(data.page * data.pageSize, data.total) : 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const query = new URLSearchParams();
    for (const name of [
      "segment",
      "eventType",
      "eventDate",
      "maxRate",
      "minRooms",
      "sort",
    ]) {
      const value = String(form.get(name) ?? "").trim();
      if (value) query.set(name, value);
    }
    const matchedCity = cityList.find(
      (item) =>
        item.city.toLocaleLowerCase() ===
        destination.trim().toLocaleLowerCase(),
    );
    if (matchedCity) query.set("city", matchedCity.city);
    const freeText = [searchText.trim(), matchedCity ? "" : destination.trim()]
      .filter(Boolean)
      .join(" ");
    if (freeText) query.set("q", freeText);
    if (guestMinimum) query.set("minCapacity", guestMinimum);
    for (const category of form.getAll("categories"))
      query.append("categories", String(category));
    if (form.get("breakout") === "on") query.set("breakout", "true");
    if (form.get("rooms150") === "on") query.set("rooms150", "true");
    query.set("pageSize", "15");
    navigateQuery(query);
  }

  function changePage(next: number) {
    const query = new URLSearchParams(key);
    query.set("page", String(next));
    navigateQuery(query);
  }

  function toggleCompare(id: string) {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((value) => value !== id));
      setCompareNotice("");
    } else if (selectedIds.length >= 3) {
      setCompareNotice(
        "Compare up to three venues at a time. Remove a venue before adding another.",
      );
    } else {
      setSelectedIds([...selectedIds, id]);
      setCompareNotice("");
    }
  }

  const cityList: PublicVenueCitiesResponse["cities"] =
    cities.value?.cities ?? [];
  return (
    <div className="venue-screen">
      <p className="eyebrow">Venue discovery</p>
      <h2>Find a space for your event</h2>
      <p>
        Explore published venues in the catalog. Event type and date prepare
        your event brief; these are not live availability.
      </p>
      <form className="venue-search-form" onSubmit={submit}>
        <div className="venue-filter-grid">
          <label>
            Search venues
            <input
              name="q"
              value={searchText}
              maxLength={120}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </label>
          <label>
            Destination
            <input
              list="venue-city-options"
              name="destination"
              value={destination}
              maxLength={120}
              onChange={(event) => setDestination(event.target.value)}
            />
            <datalist id="venue-city-options">
              {cityList.map((city) => (
                <option key={city.city} value={city.city}>
                  {city.venueCount} venues
                </option>
              ))}
            </datalist>
          </label>
          <label>
            Planning segment
            <select
              name="segment"
              defaultValue={rawQuery.get("segment") ?? "corporate"}
            >
              <option value="corporate">Corporate</option>
              <option value="social">Social</option>
            </select>
          </label>
          <label>
            Event type
            <select
              name="eventType"
              defaultValue={rawQuery.get("eventType") ?? ""}
            >
              <option value="">Choose event type</option>
              {rawQuery.get("eventType") &&
                ![
                  "conference",
                  "corporate_meeting",
                  "wedding",
                  "reception",
                  "exhibition",
                  "other",
                ].includes(rawQuery.get("eventType") ?? "") && (
                  <option value={rawQuery.get("eventType") ?? ""}>
                    {rawQuery.get("eventType")}
                  </option>
                )}
              <option value="conference">Conference</option>
              <option value="corporate_meeting">Corporate meeting</option>
              <option value="wedding">Wedding</option>
              <option value="reception">Reception</option>
              <option value="exhibition">Exhibition</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label>
            Event date
            <input
              type="date"
              name="eventDate"
              defaultValue={rawQuery.get("eventDate") ?? ""}
            />
          </label>
          <label>
            Delegates or guests
            <input
              type="number"
              aria-label="Minimum delegates or guests"
              min="0"
              max="9000"
              step="100"
              value={guestMinimum}
              onChange={(event) => setGuestMinimum(event.target.value)}
            />
          </label>
          <label>
            Maximum indicative rate (INR)
            <select name="maxRate" defaultValue={rawQuery.get("maxRate") ?? ""}>
              <option value="">Any rate (includes quote required)</option>
              {rawQuery.get("maxRate") &&
                !["100000", "250000", "500000", "1000000", "2500000"].includes(
                  rawQuery.get("maxRate") ?? "",
                ) && (
                  <option value={rawQuery.get("maxRate") ?? ""}>
                    Custom cap: ₹{rawQuery.get("maxRate")}
                  </option>
                )}
              <option value="100000">Up to ₹1 lakh</option>
              <option value="250000">Up to ₹2.5 lakh</option>
              <option value="500000">Up to ₹5 lakh</option>
              <option value="1000000">Up to ₹10 lakh</option>
              <option value="2500000">Up to ₹25 lakh</option>
            </select>
          </label>
          <label>
            Minimum on-site guest rooms
            <input
              type="number"
              name="minRooms"
              min="0"
              max="100000"
              defaultValue={rawQuery.get("minRooms") ?? ""}
            />
          </label>
          <label>
            Sort by
            <select
              name="sort"
              defaultValue={rawQuery.get("sort") ?? "recommended"}
            >
              <option value="recommended">Recommended for segment</option>
              <option value="price">Indicative rate</option>
              <option value="capacity">Capacity</option>
              <option value="rooms">Guest rooms</option>
            </select>
          </label>
        </div>
        <label className="venue-capacity-slider">
          Minimum venue capacity: {guestMinimum || "Any"}
          <input
            type="range"
            aria-label="Minimum venue capacity"
            min="0"
            max="9000"
            step="100"
            value={guestMinimum || "0"}
            onChange={(event) =>
              setGuestMinimum(
                event.target.value === "0" ? "" : event.target.value,
              )
            }
          />
        </label>
        <fieldset className="venue-category-filters">
          <legend>Venue category</legend>
          {venueIqCategoryValues.map((value) => (
            <label key={value}>
              <input
                type="checkbox"
                name="categories"
                value={value}
                defaultChecked={rawQuery.getAll("categories").includes(value)}
              />{" "}
              {categoryLabels[value]}
            </label>
          ))}
        </fieldset>
        <div className="venue-inline-filters">
          <label>
            <input
              type="checkbox"
              name="breakout"
              defaultChecked={rawQuery.get("breakout") === "true"}
            />{" "}
            Breakout rooms
          </label>
          <label>
            <input
              type="checkbox"
              name="rooms150"
              defaultChecked={rawQuery.get("rooms150") === "true"}
            />{" "}
            150+ on-site rooms
          </label>
        </div>
        <div className="venue-actions">
          <button className="button" type="submit">
            Search venues
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => {
              setSearchText("");
              navigateQuery(new URLSearchParams());
            }}
          >
            Reset filters
          </button>
          <SharePlanLauncher
            buttonLabel="Share search"
            summary={`Venue search in ${destination || "all cities"}${guestMinimum ? ` with capacity of at least ${guestMinimum}` : ""}.`}
            title="Venue search"
          />
          <a
            className="button button-secondary"
            href={`/tools/cost-estimator?city=${encodeURIComponent(destination || "Mumbai")}&guests=${encodeURIComponent(guestMinimum || "100")}&segment=${encodeURIComponent(rawQuery.get("segment") ?? "corporate")}`}
          >
            Estimate event costs
          </a>
          {selectedIds.length >= 2 && (
            <a
              className="button button-secondary"
              href={`/compare?ids=${selectedIds.join(",")}`}
            >
              Compare {selectedIds.length} venues
            </a>
          )}
          {selectedIds.length > 0 && (
            <a
              className="button"
              href={eventBriefHref({
                venueIds: selectedIds.join(","),
                city: destination,
                segment: rawQuery.get("segment") ?? "corporate",
                eventType: rawQuery.get("eventType") ?? undefined,
                eventDate: rawQuery.get("eventDate") ?? undefined,
                guests: guestMinimum,
              })}
            >
              Add selected venues to brief
            </a>
          )}
        </div>
      </form>
      {compareNotice && <p role="status">{compareNotice}</p>}
      {cities.error && (
        <div className="form-error" role="alert">
          <p>City filter list unavailable; you can still search by text.</p>
          <button
            className="button button-secondary"
            type="button"
            onClick={cities.retry}
          >
            Retry city list
          </button>
        </div>
      )}
      {data && (
        <div className="venue-stats" aria-label="Venue catalog totals">
          <span>{formatVenueIqNumber(data.stats.totalVenues)} venues</span>
          <span>{formatVenueIqNumber(data.stats.totalCities)} cities</span>
        </div>
      )}
      {request.loading && <p role="status">Loading venues…</p>}
      {request.error && (
        <div role="alert" className="form-error">
          <p>{request.error}</p>
          <button
            className="button button-secondary"
            onClick={request.retry}
            type="button"
          >
            Retry
          </button>
        </div>
      )}
      {data && !request.loading && (
        <>
          <p className="venue-result-count">
            Showing {start}–{end} of {formatVenueIqNumber(data.total)}{" "}
            properties
          </p>
          {data.items.length === 0 ? (
            <p className="venue-empty">
              No venues match these filters. Try broadening your search.
            </p>
          ) : (
            <div className="venue-card-list">
              {data.items.map((venue) => (
                <VenueCard
                  key={venue.id}
                  venue={venue}
                  selected={selectedIds.includes(venue.id)}
                  onCompare={() => toggleCompare(venue.id)}
                />
              ))}
            </div>
          )}
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            onPage={changePage}
          />
        </>
      )}
      <p className="venue-disclaimer">
        Prices and venue specifications are indicative where marked and must be
        confirmed directly. No live availability is represented.
      </p>
    </div>
  );
}

function formatDimension(value: number | null, metric: boolean) {
  if (value === null) return "—";
  const converted = metric ? venueIqFeetToMeters(value) : value;
  return `${converted}${metric ? " m" : " ft"}`;
}

export function VenueDetailScreen({ venueId }: { venueId: string }) {
  const loadVenue = useCallback(
    (signal: AbortSignal) => getVenue(venueId, signal),
    [venueId],
  );
  const request = useRequest(loadVenue, venueId);
  const [metric, setMetric] = useState(false);
  if (request.loading)
    return (
      <div className="venue-screen">
        <p role="status">Loading venue…</p>
      </div>
    );
  if (request.error)
    return (
      <div className="venue-screen">
        <p role="alert" className="form-error">
          {request.error}
        </p>
        <button
          className="button button-secondary"
          onClick={request.retry}
          type="button"
        >
          Retry
        </button>
        <p>
          <a href="/venues">Back to venues</a>
        </p>
      </div>
    );
  const venue = request.value;
  if (!venue) return null;
  return (
    <VenueDetailContent
      venue={venue}
      metric={metric}
      onUnitChange={setMetric}
    />
  );
}

function VenueDetailContent({
  venue,
  metric,
  onUnitChange,
}: {
  venue: PublicVenueDetail;
  metric: boolean;
  onUnitChange: (metric: boolean) => void;
}) {
  return (
    <div className="venue-screen venue-detail-screen">
      <a className="text-link" href="/venues">
        ← Back to venues
      </a>
      <p className="eyebrow">
        {venue.category.replaceAll("_", " ")} · {venue.city}
      </p>
      <h2>{venue.name}</h2>
      {venue.isSample && (
        <p className="venue-sample-label">
          Sample listing — fictional, for demonstration
        </p>
      )}
      {venue.photoUrl && (
        <img className="venue-detail-photo" src={venue.photoUrl} alt="" />
      )}
      <p>{venue.area}</p>
      <div className="planning-actions">
        <SharePlanLauncher
          buttonLabel="Share venue"
          summary={`${venue.name}, ${venue.city}. ${venue.guestRooms === null ? "No on-site guest rooms recorded." : `${venue.guestRooms} on-site guest rooms.`} Indicative rate: ${venue.indicativeRateInr === null ? "on request" : formatVenueIqINR(venue.indicativeRateInr)}.`}
          title="Venue details"
        />
        <a
          className="button button-secondary"
          href={`/tools/cost-estimator?venueId=${encodeURIComponent(venue.id)}&city=${encodeURIComponent(venue.city)}&guests=100&segment=corporate&venueCategory=${encodeURIComponent(venue.category)}&indicativeRateInr=${venue.indicativeRateInr ?? "null"}`}
        >
          Estimate event costs
        </a>
        <a
          className="button button-secondary"
          href={`/tools/travel?destination=${encodeURIComponent(venue.city)}`}
        >
          Plan group travel
        </a>
        <a
          className="button"
          href={eventBriefHref({ venueId: venue.id, city: venue.city })}
        >
          Add to event brief
        </a>
        <a
          className="button button-secondary"
          href={`/supplier?venueId=${encodeURIComponent(venue.id)}`}
        >
          Manage or Claim This Venue
        </a>
      </div>
      <dl className="venue-facts">
        <div>
          <dt>On-site guest rooms</dt>
          <dd>
            {venue.guestRooms === null
              ? "No on-site guest rooms"
              : formatVenueIqNumber(venue.guestRooms)}
          </dd>
        </div>
        <div>
          <dt>Adjacent hotel rooms</dt>
          <dd>
            {venue.adjacentHotelRooms === null
              ? "Not recorded"
              : formatVenueIqNumber(venue.adjacentHotelRooms)}
          </dd>
        </div>
        <div>
          <dt>Venue total event capacity</dt>
          <dd>
            {venue.eventCapacity.value === null
              ? "On request"
              : `${formatVenueIqNumber(venue.eventCapacity.value)} (${venue.eventCapacity.status})`}
          </dd>
        </div>
        <div>
          <dt>Indicative rate</dt>
          <dd>
            {venue.indicativeRateInr === null
              ? "Rate on request"
              : formatVenueIqINR(venue.indicativeRateInr)}
          </dd>
        </div>
        <div>
          <dt>Breakout rooms</dt>
          <dd>
            {venue.hasBreakoutRooms === null
              ? "Not recorded"
              : venue.hasBreakoutRooms
                ? "Yes, recorded"
                : "No, recorded"}
          </dd>
        </div>
        <div>
          <dt>Outdoor space</dt>
          <dd>
            {venue.hasOutdoorSpace ? "Recorded" : "No outdoor space recorded"}
          </dd>
        </div>
      </dl>
      {venue.venueSummary && <p>{venue.venueSummary}</p>}
      <div className="venue-hall-heading">
        <h3>Halls and spaces</h3>
        <button
          type="button"
          className="button button-secondary"
          aria-pressed={metric}
          onClick={() => onUnitChange(!metric)}
        >
          Show dimensions in {metric ? "feet" : "metres"}
        </button>
      </div>
      {venue.halls.length === 0 ? (
        <p>Hall dimensions and seating details on request.</p>
      ) : (
        <div className="venue-hall-list">
          {venue.halls.map((hall) => (
            <article className="venue-hall-card" key={hall.id}>
              <h4>{hall.name}</h4>
              {hall.level && <p>Level: {hall.level}</p>}
              <p>{hall.spaceType.replaceAll("_", " ")}</p>
              <p>
                Dimensions L × W × H:{" "}
                {formatDimension(hall.dimensions.lengthFt, metric)} ×{" "}
                {formatDimension(hall.dimensions.widthFt, metric)} ×{" "}
                {formatDimension(hall.dimensions.heightFt, metric)} · Area:{" "}
                {hall.dimensions.areaSqFt === null
                  ? "—"
                  : `${metric ? Math.round(hall.dimensions.areaSqFt * 0.092903 * 10) / 10 : hall.dimensions.areaSqFt}${metric ? " m²" : " sq ft"}`}
              </p>
              <dl className="venue-capacity-grid">
                {Object.entries(hall.capacities).map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{formatVenueIqNumber(value)}</dd>
                  </div>
                ))}
              </dl>
              {hall.divisibilityNote && (
                <p>Divisibility: {hall.divisibilityNote}</p>
              )}
              {hall.photoUrl && (
                <img src={hall.photoUrl} alt="" loading="lazy" />
              )}
            </article>
          ))}
        </div>
      )}
      <p className="venue-disclaimer">
        {venue.dataConfidence === "indicative"
          ? "Some catalog details are provisional."
          : "Catalog details may require confirmation."}{" "}
        Confirm all specifications and pricing with the venue. This page does
        not show live availability.
      </p>
    </div>
  );
}

export function HallFinderScreen() {
  const params = useMemo(() => queryFromLocation(), []);
  const key = params.toString();
  const loadHalls = useCallback(
    (signal: AbortSignal) => listHalls(new URLSearchParams(key), signal),
    [key],
  );
  const request = useRequest(loadHalls, key);
  const data: PublicHallListResponse | undefined = request.value;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const query = new URLSearchParams();
    for (const keyName of ["q", "minTheatre", "minArea", "minHeight"]) {
      const value = String(form.get(keyName) ?? "").trim();
      if (value) query.set(keyName, value);
    }
    query.set("pageSize", "6");
    navigateQuery(query);
  }
  return (
    <div className="venue-screen">
      <p className="eyebrow">Cross-venue search</p>
      <h2>Find a hall or event space</h2>
      <p>
        Search published non-duplicate hall records. Dimensions and seating are
        subject to confirmation.
      </p>
      <form className="venue-search-form" onSubmit={submit}>
        <div className="venue-filter-grid">
          <label>
            Hall, venue or city
            <input
              name="q"
              defaultValue={params.get("q") ?? ""}
              maxLength={120}
            />
          </label>
          <label>
            Minimum theatre seating
            <input
              type="number"
              name="minTheatre"
              min="0"
              max="9000"
              defaultValue={params.get("minTheatre") ?? ""}
            />
          </label>
          <label>
            Minimum area (sq ft)
            <input
              type="number"
              name="minArea"
              min="0"
              max="1000000"
              defaultValue={params.get("minArea") ?? ""}
            />
          </label>
          <label>
            Minimum height (ft)
            <input
              type="number"
              name="minHeight"
              min="0"
              max="500"
              defaultValue={params.get("minHeight") ?? ""}
            />
          </label>
        </div>
        <div className="venue-actions">
          <button className="button" type="submit">
            Search halls
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => navigateQuery(new URLSearchParams())}
          >
            Reset filters
          </button>
        </div>
      </form>
      {request.loading && <p role="status">Loading halls…</p>}
      {request.error && (
        <div role="alert" className="form-error">
          <p>{request.error}</p>
          <button
            className="button button-secondary"
            onClick={request.retry}
            type="button"
          >
            Retry
          </button>
        </div>
      )}
      {data && (
        <>
          <p>{formatVenueIqNumber(data.total)} halls match these filters.</p>
          {data.items.length === 0 ? (
            <p>No halls match these filters.</p>
          ) : (
            <div className="venue-hall-list">
              {data.items.map((hall) => (
                <article className="venue-hall-card" key={hall.id}>
                  <h3>
                    <a href={`/venues/${encodeURIComponent(hall.venue.id)}`}>
                      {hall.name}
                    </a>
                  </h3>
                  <p>
                    {hall.venue.name} · {hall.venue.city}
                    {hall.level ? ` · ${hall.level}` : ""}
                  </p>
                  <p>
                    Theatre: {formatVenueIqNumber(hall.capacities.theatre)} ·
                    Area:{" "}
                    {hall.dimensions.areaSqFt === null
                      ? "—"
                      : `${formatVenueIqNumber(hall.dimensions.areaSqFt)} sq ft`}{" "}
                    · Height: {formatDimension(hall.dimensions.heightFt, false)}
                  </p>
                </article>
              ))}
            </div>
          )}
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            onPage={(page) => {
              const query = new URLSearchParams(key);
              query.set("page", String(page));
              navigateQuery(query);
            }}
          />
        </>
      )}
      <p className="venue-disclaimer">
        Hall capacities and dimensions are catalog data, not a live availability
        or booking guarantee.
      </p>
    </div>
  );
}

export function VenueCompareScreen() {
  const ids = useMemo(
    () =>
      new URLSearchParams(window.location.search)
        .get("ids")
        ?.split(",")
        .filter(Boolean) ?? [],
    [],
  );
  const key = ids.join(",");
  const loadComparison = useCallback(
    (signal: AbortSignal) => compareVenues(ids, signal),
    [ids],
  );
  const request = useRequest(
    loadComparison,
    key,
    ids.length >= 2 && ids.length <= 3,
  );
  if (ids.length < 2)
    return (
      <div className="venue-screen">
        <h2>Compare venues</h2>
        <p>Select at least two venues from discovery to compare them.</p>
        <a className="button" href="/venues">
          Find venues
        </a>
      </div>
    );
  if (ids.length > 3)
    return (
      <div className="venue-screen">
        <h2>Compare venues</h2>
        <p role="alert">
          Compare up to three venues at a time. Return to discovery and remove a
          selection.
        </p>
        <a href="/venues">Back to venues</a>
      </div>
    );
  if (request.loading)
    return (
      <div className="venue-screen">
        <p role="status">Loading comparison…</p>
      </div>
    );
  if (request.error)
    return (
      <div className="venue-screen">
        <p role="alert" className="form-error">
          {request.error}
        </p>
        <button
          className="button button-secondary"
          onClick={request.retry}
          type="button"
        >
          Retry
        </button>
      </div>
    );
  const items = request.value?.items ?? [];
  return (
    <div className="venue-screen">
      <p className="eyebrow">Side by side</p>
      <h2>Compare venues</h2>
      <SharePlanLauncher
        buttonLabel="Share comparison"
        summary={items
          .map(
            (venue) =>
              `${venue.name} — ${venue.city}; ${venue.hallCount} visible halls; rate ${venue.indicativeRateInr === null ? "on request" : formatVenueIqINR(venue.indicativeRateInr)}.`,
          )
          .join("\n")}
        title="Venue comparison"
      />
      <a
        className="button"
        href={eventBriefHref({
          venueIds: items.map((venue) => venue.id).join(","),
          city: items[0]?.city,
        })}
      >
        Add compared venues to event brief
      </a>
      <div className="venue-compare-grid">
        {items.map((venue) => (
          <article className="venue-compare-card" key={venue.id}>
            {venue.isSample && (
              <p className="venue-sample-label">
                Sample listing — fictional, for demonstration
              </p>
            )}
            <h3>
              <a href={`/venues/${encodeURIComponent(venue.id)}`}>
                {venue.name}
              </a>
            </h3>
            <a
              className="button button-secondary"
              href={eventBriefHref({ venueId: venue.id, city: venue.city })}
            >
              Add to event brief
            </a>
            <dl>
              <div>
                <dt>City</dt>
                <dd>{venue.city}</dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{venue.category.replaceAll("_", " ")}</dd>
              </div>
              <div>
                <dt>On-site guest rooms</dt>
                <dd>
                  {venue.guestRooms === null
                    ? "No on-site guest rooms"
                    : formatVenueIqNumber(venue.guestRooms)}
                </dd>
              </div>
              <div>
                <dt>Event capacity</dt>
                <dd>
                  {venue.eventCapacity.value === null
                    ? "On request"
                    : `${formatVenueIqNumber(venue.eventCapacity.value)} (${venue.eventCapacity.scope})`}
                </dd>
              </div>
              <div>
                <dt>Indicative rate</dt>
                <dd>
                  {venue.indicativeRateInr === null
                    ? "Rate on request"
                    : formatVenueIqINR(venue.indicativeRateInr)}
                </dd>
              </div>
              <div>
                <dt>Breakout rooms</dt>
                <dd>
                  {venue.hasBreakoutRooms === null
                    ? "Not recorded"
                    : venue.hasBreakoutRooms
                      ? "Recorded"
                      : "Not recorded"}
                </dd>
              </div>
              <div>
                <dt>Visible hall records</dt>
                <dd>{venue.hallCount}</dd>
              </div>
              <div>
                <dt>Data confidence</dt>
                <dd>
                  {venue.dataConfidence === "indicative"
                    ? "Indicative"
                    : "Hotel-published source"}
                </dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
      <p className="venue-disclaimer">
        Catalog comparison only. Confirm details, pricing and availability
        directly with each venue.
      </p>
    </div>
  );
}

export function VenueFeatureDeferredScreen() {
  const path = window.location.pathname;
  const eventBriefs = path === "/event-briefs";
  const suppliers = path === "/suppliers";
  return (
    <div className="venue-screen">
      <h2>
        {eventBriefs
          ? "Create an event brief"
          : suppliers
            ? "Venue suppliers"
            : "Not available yet"}
      </h2>
      <p>
        {eventBriefs
          ? "Event briefs are currently created when requesting a service booking."
          : suppliers
            ? "A VenueIQ supplier catalog is not included in this release. Browse published Evently service listings instead."
            : "This planning feature is not included in the current VenueIQ release."}
      </p>
      {(eventBriefs || suppliers) && (
        <a className="button" href="/services">
          {eventBriefs
            ? "Find a service to request"
            : "Browse service listings"}
        </a>
      )}
      <a href="/plan">Back to planning</a>
    </div>
  );
}
