import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  calculateGroupTravelEstimate,
  calculateMiceEstimate,
  deserializePlanState,
  formatPlanRupees,
  groupTravelInputSchema,
  miceEstimatorInputSchema,
  serializePlanState,
  type GroupTravelInput,
  type MiceEstimatorInput,
} from "@evently/shared";
import { SharePlanLauncher } from "./SharePlanModal.js";
import { getVenue } from "./venues-api.js";

function fromQuery(): MiceEstimatorInput {
  const query = new URLSearchParams(window.location.search);
  const safe = deserializePlanState(query);
  const defaults: MiceEstimatorInput = {
    city: "Mumbai",
    cityTier: "tier_1",
    segment: "corporate",
    venueCategory: "business_hotel",
    guests: 100,
    days: 1,
    roomNights: 0,
    guestRoomsNeeded: 0,
    cateringTier: "standard",
    productionLevel: "essential",
    indicativeRateInr: null,
    roomRateInr: 5_000,
  };
  const partial: Record<string, unknown> = {};
  for (const key of [
    "city",
    "cityTier",
    "segment",
    "venueCategory",
    "cateringTier",
    "productionLevel",
  ]) {
    const value = query.get(key);
    if (value !== null) partial[key] = value;
  }
  for (const key of [
    "guests",
    "days",
    "roomNights",
    "guestRoomsNeeded",
    "roomRateInr",
    "indicativeRateInr",
  ]) {
    const value = query.get(key);
    if (value !== null && (value === "null" || /^\d+$/.test(value))) {
      partial[key] = value === "null" ? null : Number(value);
    }
  }
  const value = {
    ...defaults,
    ...(safe.success ? safe.data.estimator : undefined),
    ...partial,
  };
  const parsed = miceEstimatorInputSchema.safeParse(value);
  return parsed.success ? parsed.data : defaults;
}

function fromTravelQuery(): GroupTravelInput {
  const defaults: GroupTravelInput = {
    origin: "Delhi",
    destination: "Mumbai",
    delegates: 100,
    outOfTownPercent: 50,
    flightPercent: 50,
    railRoadPercent: 50,
    transferMode: "shuttle",
    localShuttleDays: 2,
  };
  const query = new URLSearchParams(window.location.search);
  const safe = deserializePlanState(query);
  const partial: Record<string, unknown> = {};
  for (const key of ["origin", "destination", "transferMode"]) {
    const value = query.get(key);
    if (value !== null) partial[key] = value;
  }
  for (const key of [
    "delegates",
    "outOfTownPercent",
    "flightPercent",
    "railRoadPercent",
    "localShuttleDays",
  ]) {
    const value = query.get(key);
    if (value !== null && /^\d+(?:\.\d+)?$/.test(value))
      partial[key] = Number(value);
  }
  const value = {
    ...defaults,
    ...(safe.success ? safe.data.travel : undefined),
    ...partial,
  };
  const parsed = groupTravelInputSchema.safeParse(value);
  return parsed.success ? parsed.data : defaults;
}

function useNumberChange<T extends object>(
  setValue: (next: T) => void,
  current: T,
  nullable: readonly string[] = [],
) {
  return (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.currentTarget;
    const nextValue: unknown =
      value === "" && nullable.includes(name) ? null : Number(value);
    setValue({ ...current, [name]: nextValue });
  };
}

function EstimateCard({
  title,
  lines,
  total,
  disclaimer,
  assumptions,
}: {
  title: string;
  lines: { label: string; amountInr: number }[];
  total: number;
  disclaimer: string;
  assumptions: string[];
}) {
  return (
    <section aria-label={title} className="planning-estimate-card">
      <h3>{title}</h3>
      <dl>
        {lines.map((line) => (
          <div key={line.label}>
            <dt>{line.label}</dt>
            <dd>{formatPlanRupees(line.amountInr)}</dd>
          </div>
        ))}
        <div className="planning-total">
          <dt>Estimated total</dt>
          <dd>{formatPlanRupees(total)}</dd>
        </div>
      </dl>
      <p className="venue-disclaimer">{disclaimer}</p>
      <ul>
        {assumptions.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

export function CostEstimatorScreen() {
  const [input, setInput] = useState(fromQuery);
  const userEdited = useRef(false);
  const updateInput = (next: MiceEstimatorInput) => {
    userEdited.current = true;
    setInput(next);
  };
  const selectedQuery = new URLSearchParams(window.location.search);
  const selectedVenueId = selectedQuery.get("venueId");
  const selectedRateIsPresent = selectedQuery.has("indicativeRateInr");
  const queryCity = selectedQuery.get("city");
  const [selectedVenueName, setSelectedVenueName] = useState("");
  const [selectedVenueMessage, setSelectedVenueMessage] = useState("");
  useEffect(() => {
    if (!selectedVenueId) return;
    const controller = new AbortController();
    void getVenue(selectedVenueId, controller.signal)
      .then((venue) => {
        setSelectedVenueName(venue.name);
        if (!selectedRateIsPresent && !userEdited.current) {
          setInput((current) => ({
            ...current,
            city: queryCity ?? venue.city,
            venueCategory: venue.category,
            indicativeRateInr: venue.indicativeRateInr,
          }));
        }
        setSelectedVenueMessage(
          "Venue details loaded from the public catalog.",
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSelectedVenueMessage(
            "This venue is no longer available. The estimate uses the selected category assumptions.",
          );
        }
      });
    return () => controller.abort();
  }, [queryCity, selectedRateIsPresent, selectedVenueId]);
  const updateNumber = useNumberChange(updateInput, input, [
    "indicativeRateInr",
  ]);
  const validation = miceEstimatorInputSchema.safeParse(input);
  const estimate = calculateMiceEstimate(
    validation.success ? validation.data : fromQueryDefaults(),
  );
  const shareInput = validation.success ? validation.data : fromQueryDefaults();
  const query = serializePlanState({ estimator: shareInput });
  const summary = `Event estimate${selectedVenueName ? ` for ${selectedVenueName}` : ""} in ${shareInput.city}, ${shareInput.guests} guests over ${shareInput.days} days. Expected total ${formatPlanRupees(estimate.totalInr)}; range ${formatPlanRupees(estimate.rangeInr.low)}–${formatPlanRupees(estimate.rangeInr.high)}.`;
  const valid = validation.success;

  return (
    <div className="venue-screen planning-tool-screen">
      <p className="eyebrow">VenueIQ planning</p>
      <h2>MICE event cost estimator</h2>
      <p>{estimate.disclaimer}</p>
      {selectedVenueMessage && <p role="status">{selectedVenueMessage}</p>}
      <form
        className="planning-form"
        onSubmit={(event) => event.preventDefault()}
      >
        <label>
          Destination city
          <input
            name="city"
            maxLength={120}
            value={input.city}
            onChange={(event) =>
              updateInput({ ...input, city: event.target.value })
            }
          />
        </label>
        <label>
          City tier
          <select
            name="cityTier"
            value={input.cityTier}
            onChange={(event) =>
              updateInput({
                ...input,
                cityTier: event.target.value as MiceEstimatorInput["cityTier"],
              })
            }
          >
            <option value="tier_1">Tier 1</option>
            <option value="tier_2">Tier 2</option>
            <option value="tier_3">Tier 3</option>
          </select>
        </label>
        <label>
          Segment
          <select
            name="segment"
            value={input.segment}
            onChange={(event) =>
              updateInput({
                ...input,
                segment: event.target.value as MiceEstimatorInput["segment"],
              })
            }
          >
            <option value="corporate">Corporate</option>
            <option value="social">Social</option>
          </select>
        </label>
        <label>
          Venue category
          <select
            name="venueCategory"
            value={input.venueCategory}
            onChange={(event) =>
              updateInput({
                ...input,
                venueCategory: event.target
                  .value as MiceEstimatorInput["venueCategory"],
              })
            }
          >
            <option value="five_star">Five star</option>
            <option value="four_star">Four star</option>
            <option value="business_hotel">Business hotel</option>
            <option value="resort">Resort</option>
          </select>
        </label>
        <label>
          Delegates or guests
          <input
            name="guests"
            type="number"
            min="1"
            max="100000"
            value={input.guests}
            onChange={updateNumber}
          />
        </label>
        <label>
          Event days
          <input
            name="days"
            type="number"
            min="1"
            max="365"
            value={input.days}
            onChange={updateNumber}
          />
        </label>
        <label>
          Guest room nights
          <input
            name="roomNights"
            type="number"
            min="0"
            max="365000"
            value={input.roomNights}
            onChange={updateNumber}
          />
        </label>
        <label>
          Guest rooms needed
          <input
            name="guestRoomsNeeded"
            type="number"
            min="0"
            max="100000"
            value={input.guestRoomsNeeded}
            onChange={updateNumber}
          />
        </label>
        <label>
          Catering tier
          <select
            name="cateringTier"
            value={input.cateringTier}
            onChange={(event) =>
              updateInput({
                ...input,
                cateringTier: event.target
                  .value as MiceEstimatorInput["cateringTier"],
              })
            }
          >
            <option value="basic">Basic</option>
            <option value="standard">Standard</option>
            <option value="premium">Premium</option>
          </select>
        </label>
        <label>
          AV and production
          <select
            name="productionLevel"
            value={input.productionLevel}
            onChange={(event) =>
              updateInput({
                ...input,
                productionLevel: event.target
                  .value as MiceEstimatorInput["productionLevel"],
              })
            }
          >
            <option value="essential">Essential</option>
            <option value="standard">Standard</option>
            <option value="full">Full production</option>
          </select>
        </label>
        <label>
          Selected venue indicative rate (INR)
          <input
            name="indicativeRateInr"
            type="number"
            min="0"
            max="1000000000"
            value={input.indicativeRateInr ?? ""}
            onChange={updateNumber}
          />
        </label>
        <label>
          Room rate assumption per night (INR)
          <input
            name="roomRateInr"
            type="number"
            min="0"
            max="100000000"
            value={input.roomRateInr}
            onChange={updateNumber}
          />
        </label>
        <div className="planning-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => updateInput(fromQueryDefaults())}
          >
            Reset to defaults
          </button>
          <SharePlanLauncher
            buttonLabel="Share estimate"
            title="Event cost estimate"
            summary={summary}
            shareUrl={`${window.location.origin}/tools/cost-estimator?${query.toString()}`}
            disabled={!valid}
          />
          <a
            className="button button-secondary"
            href={`/venues?city=${encodeURIComponent(input.city)}&segment=${input.segment}`}
          >
            Find venues
          </a>
          <a
            className="button button-secondary"
            href={`/event-briefs?${query.toString()}`}
          >
            Continue to event brief
          </a>
        </div>
      </form>
      {!valid && (
        <p role="alert">
          Check the entered values before sharing this estimate.
        </p>
      )}
      <p>
        Per guest: <strong>{formatPlanRupees(estimate.perGuestInr)}</strong>
      </p>
      <p>
        Low {formatPlanRupees(estimate.rangeInr.low)} · Expected{" "}
        {formatPlanRupees(estimate.rangeInr.expected)} · High{" "}
        {formatPlanRupees(estimate.rangeInr.high)}
      </p>
      <EstimateCard
        title="Itemized event estimate"
        lines={[
          ...estimate.lines,
          {
            label: "Contingency allowance (10%)",
            amountInr: estimate.contingencyInr,
          },
        ]}
        total={estimate.totalInr}
        disclaimer={estimate.disclaimer}
        assumptions={estimate.assumptions}
      />
      <p className="muted">
        Share URL state:{" "}
        <a href={`/tools/cost-estimator?${query.toString()}`}>
          Open this estimate
        </a>
      </p>
    </div>
  );
}

function fromQueryDefaults(): MiceEstimatorInput {
  return {
    city: "Mumbai",
    cityTier: "tier_1",
    segment: "corporate",
    venueCategory: "business_hotel",
    guests: 100,
    days: 1,
    roomNights: 0,
    guestRoomsNeeded: 0,
    cateringTier: "standard",
    productionLevel: "essential",
    indicativeRateInr: null,
    roomRateInr: 5_000,
  };
}

export function GroupTravelScreen() {
  const [input, setInput] = useState(fromTravelQuery);
  const updateNumber = useNumberChange(setInput, input);
  const validation = groupTravelInputSchema.safeParse(input);
  const validInput: GroupTravelInput = validation.success
    ? validation.data
    : {
        origin: "Delhi",
        destination: "Mumbai",
        delegates: 100,
        outOfTownPercent: 50,
        flightPercent: 50,
        railRoadPercent: 50,
        transferMode: "shuttle",
        localShuttleDays: 2,
      };
  const estimate = calculateGroupTravelEstimate(validInput);
  const query = serializePlanState({ travel: validInput });
  const summary = `${estimate.logisticsSummary} Estimated transport allowance: ${formatPlanRupees(estimate.totalInr)}.`;
  return (
    <div className="venue-screen planning-tool-screen">
      <p className="eyebrow">VenueIQ planning</p>
      <h2>Group travel and logistics</h2>
      <p>{estimate.disclaimer}</p>
      <form
        className="planning-form"
        onSubmit={(event) => event.preventDefault()}
      >
        <label>
          Origin city or hub
          <input
            maxLength={120}
            value={input.origin}
            onChange={(event) =>
              setInput({ ...input, origin: event.target.value })
            }
          />
        </label>
        <label>
          Destination city
          <input
            maxLength={120}
            value={input.destination}
            onChange={(event) =>
              setInput({ ...input, destination: event.target.value })
            }
          />
        </label>
        <label>
          Total delegates
          <input
            name="delegates"
            type="number"
            min="1"
            max="100000"
            value={input.delegates}
            onChange={updateNumber}
          />
        </label>
        <label>
          Out-of-town delegates (%)
          <input
            name="outOfTownPercent"
            type="number"
            min="0"
            max="100"
            value={input.outOfTownPercent}
            onChange={updateNumber}
          />
        </label>
        <label>
          Flight share (%)
          <input
            name="flightPercent"
            type="number"
            min="0"
            max="100"
            value={input.flightPercent}
            onChange={(event) => {
              const flightPercent = Number(event.target.value);
              setInput({
                ...input,
                flightPercent,
                railRoadPercent: 100 - flightPercent,
              });
            }}
          />
        </label>
        <label>
          Rail/road share (%)
          <input
            name="railRoadPercent"
            type="number"
            min="0"
            max="100"
            value={input.railRoadPercent}
            onChange={(event) => {
              const railRoadPercent = Number(event.target.value);
              setInput({
                ...input,
                railRoadPercent,
                flightPercent: 100 - railRoadPercent,
              });
            }}
          />
        </label>
        <label>
          Airport/station transfers
          <select
            value={input.transferMode}
            onChange={(event) =>
              setInput({
                ...input,
                transferMode: event.target
                  .value as GroupTravelInput["transferMode"],
                localShuttleDays:
                  event.target.value === "none" ? 0 : input.localShuttleDays,
              })
            }
          >
            <option value="none">No transfers</option>
            <option value="shuttle">Shared shuttle</option>
            <option value="bus">Bus</option>
            <option value="taxi">Taxi allowance</option>
          </select>
        </label>
        <label>
          Local shuttle days
          <input
            name="localShuttleDays"
            type="number"
            min="0"
            max="90"
            value={input.localShuttleDays}
            onChange={updateNumber}
          />
        </label>
        <div className="planning-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() =>
              setInput({
                origin: "Delhi",
                destination: "Mumbai",
                delegates: 100,
                outOfTownPercent: 50,
                flightPercent: 50,
                railRoadPercent: 50,
                transferMode: "shuttle",
                localShuttleDays: 2,
              })
            }
          >
            Reset to defaults
          </button>
          <SharePlanLauncher
            buttonLabel="Share travel plan"
            title="Group travel estimate"
            summary={summary}
            shareUrl={`${window.location.origin}/tools/travel?${query.toString()}`}
            disabled={!validation.success}
          />
          <a
            className="button button-secondary"
            href={`/venues?city=${encodeURIComponent(input.destination)}`}
          >
            Find venues
          </a>
        </div>
      </form>
      {!validation.success && (
        <p role="alert">
          Check travel counts and ensure the flight and rail/road shares total
          100%.
        </p>
      )}
      <p>
        {estimate.logisticsSummary} {estimate.counts.flights} flight and{" "}
        {estimate.counts.railRoad} rail/road allowances.
      </p>
      <EstimateCard
        title="Itemized travel estimate"
        lines={estimate.lines}
        total={estimate.totalInr}
        disclaimer={estimate.disclaimer}
        assumptions={estimate.assumptions}
      />
      <p className="muted">
        <a href={`/tools/travel?${query.toString()}`}>Open this travel plan</a>
      </p>
    </div>
  );
}
