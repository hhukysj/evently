import { z } from "zod";
import { venueSearchQuerySchema } from "./venues.js";

const city = z.string().trim().min(1).max(120);
const positiveInteger = (max: number) => z.number().int().min(0).max(max);

export const miceEstimatorInputSchema = z
  .strictObject({
    city,
    cityTier: z.enum(["tier_1", "tier_2", "tier_3"]),
    segment: z.enum(["corporate", "social"]),
    venueCategory: z.enum([
      "five_star",
      "four_star",
      "business_hotel",
      "resort",
    ]),
    guests: z.number().int().min(1).max(100_000),
    days: z.number().int().min(1).max(365),
    roomNights: positiveInteger(365_000),
    guestRoomsNeeded: positiveInteger(100_000),
    cateringTier: z.enum(["basic", "standard", "premium"]),
    productionLevel: z.enum(["essential", "standard", "full"]),
    indicativeRateInr: z.number().int().min(0).max(1_000_000_000).nullable(),
    roomRateInr: z.number().int().min(0).max(100_000_000),
  })
  .refine((value) => value.roomNights === 0 || value.guestRoomsNeeded > 0, {
    path: ["guestRoomsNeeded"],
    message: "Enter rooms when room nights are planned.",
  })
  .refine(
    (value) =>
      value.roomNights * value.guestRoomsNeeded * value.roomRateInr <=
      1_000_000_000_000_000,
    {
      path: ["roomRateInr"],
      message: "Room estimate is above the supported planning range.",
    },
  );

export type MiceEstimatorInput = z.infer<typeof miceEstimatorInputSchema>;

export const groupTravelInputSchema = z
  .strictObject({
    origin: city,
    destination: city,
    delegates: z.number().int().min(1).max(100_000),
    outOfTownPercent: z.number().min(0).max(100),
    flightPercent: z.number().min(0).max(100),
    railRoadPercent: z.number().min(0).max(100),
    transferMode: z.enum(["none", "shuttle", "bus", "taxi"]),
    localShuttleDays: positiveInteger(90),
  })
  .superRefine((value, context) => {
    if (Math.abs(value.flightPercent + value.railRoadPercent - 100) > 0.001) {
      context.addIssue({
        code: "custom",
        path: ["railRoadPercent"],
        message: "Flight and rail/road shares must total 100%.",
      });
    }
    if (value.transferMode === "none" && value.localShuttleDays > 0) {
      context.addIssue({
        code: "custom",
        path: ["localShuttleDays"],
        message: "Set shuttle days to zero when no transfers are selected.",
      });
    }
  });

export type GroupTravelInput = z.infer<typeof groupTravelInputSchema>;

export interface EstimateLine {
  label: string;
  amountInr: number;
}

export interface MiceEstimate {
  lines: EstimateLine[];
  subtotalInr: number;
  contingencyInr: number;
  totalInr: number;
  perGuestInr: number;
  rangeInr: { low: number; expected: number; high: number };
  disclaimer: string;
  assumptions: string[];
}

export interface GroupTravelEstimate {
  counts: { outOfTown: number; flights: number; railRoad: number };
  lines: EstimateLine[];
  totalInr: number;
  logisticsSummary: string;
  disclaimer: string;
  assumptions: string[];
}

const DISCLAIMER =
  "Indicative planning estimate — confirm actual quotes with venues and suppliers.";

const cityFactor = { tier_1: 1.2, tier_2: 1, tier_3: 0.85 } as const;
const venueDailyRate = {
  five_star: 500_000,
  four_star: 300_000,
  business_hotel: 180_000,
  resort: 250_000,
} as const;
const cateringPerGuestDay = {
  basic: 900,
  standard: 1_600,
  premium: 2_800,
} as const;
const productionPerGuestDay = {
  essential: 250,
  standard: 700,
  full: 1_500,
} as const;

const rupees = (value: number) => Math.round(value);

export function calculateMiceEstimate(input: MiceEstimatorInput): MiceEstimate {
  const validated = miceEstimatorInputSchema.parse(input);
  const factor = cityFactor[validated.cityTier];
  const venueFallback = rupees(
    venueDailyRate[validated.venueCategory] * factor * validated.days,
  );
  const venue = validated.indicativeRateInr ?? venueFallback;
  const catering = rupees(
    cateringPerGuestDay[validated.cateringTier] *
      validated.guests *
      validated.days *
      factor,
  );
  const rooms = rupees(
    validated.guestRoomsNeeded *
      validated.roomNights *
      validated.roomRateInr *
      factor,
  );
  const production = rupees(
    productionPerGuestDay[validated.productionLevel] *
      validated.guests *
      validated.days *
      factor,
  );
  const decor = rupees(
    (validated.segment === "social" ? 180 : 100) *
      validated.guests *
      validated.days *
      factor,
  );
  const lines: EstimateLine[] = [
    { label: "Venue and hall rental", amountInr: venue },
    { label: "Food and catering", amountInr: catering },
    { label: "Guest room block", amountInr: rooms },
    { label: "AV and production", amountInr: production },
    { label: "Décor, stage and branding", amountInr: decor },
  ];
  const subtotalInr = lines.reduce((total, line) => total + line.amountInr, 0);
  const contingencyInr = rupees(subtotalInr * 0.1);
  const totalInr = subtotalInr + contingencyInr;
  return {
    lines,
    subtotalInr,
    contingencyInr,
    totalInr,
    perGuestInr: rupees(totalInr / validated.guests),
    rangeInr: {
      low: rupees(totalInr * 0.85),
      expected: totalInr,
      high: rupees(totalInr * 1.2),
    },
    disclaimer: DISCLAIMER,
    assumptions: [
      "Model assumptions only: venue category/day, city tier and selected catering and production levels are not supplier quotes.",
      validated.indicativeRateInr === null
        ? "No venue rate was selected; the model uses its category and city-tier planning allowance."
        : "The selected venue's published indicative rate is used as the venue line only.",
      "Guest rooms use the editable room-rate assumption. GST is not added; confirm tax treatment with suppliers.",
    ],
  };
}

const travelFarePerPerson = { flight: 5_000, railRoad: 1_800 } as const;
const transferPerPersonDay = {
  none: 0,
  shuttle: 350,
  bus: 600,
  taxi: 1_000,
} as const;

export function calculateGroupTravelEstimate(
  input: GroupTravelInput,
): GroupTravelEstimate {
  const validated = groupTravelInputSchema.parse(input);
  const outOfTown = Math.ceil(
    (validated.delegates * validated.outOfTownPercent) / 100,
  );
  const flights = Math.round((outOfTown * validated.flightPercent) / 100);
  const railRoad = outOfTown - flights;
  const air = flights * travelFarePerPerson.flight;
  const ground = railRoad * travelFarePerPerson.railRoad;
  const transfers =
    outOfTown *
    validated.localShuttleDays *
    transferPerPersonDay[validated.transferMode];
  return {
    counts: { outOfTown, flights, railRoad },
    lines: [
      { label: "Indicative air travel allowance", amountInr: air },
      { label: "Indicative rail/road travel allowance", amountInr: ground },
      { label: "Local transfers", amountInr: transfers },
    ],
    totalInr: air + ground + transfers,
    logisticsSummary: `${outOfTown} of ${validated.delegates} delegates are marked out of town for ${validated.origin} to ${validated.destination}; ${validated.transferMode} transfers are planned for ${validated.localShuttleDays} days.`,
    disclaimer:
      "Indicative planning estimate — fares and local transport are assumptions, not live prices or availability. Confirm routes and quotes with travel providers.",
    assumptions: [
      "Model fare allowances: ₹5,000 per flight delegate and ₹1,800 per rail/road delegate.",
      `Transfer allowance: ₹${transferPerPersonDay[validated.transferMode].toLocaleString("en-IN")} per out-of-town delegate per day.`,
      "Actual fares depend on route, dates, class, taxes and supplier availability.",
    ],
  };
}

export const shareablePlanStateSchema = z.strictObject({
  venueFilters: venueSearchQuerySchema.optional(),
  comparisonIds: z.array(z.uuid()).max(3).optional(),
  estimator: miceEstimatorInputSchema.optional(),
  travel: groupTravelInputSchema.optional(),
});

export type ShareablePlanState = z.input<typeof shareablePlanStateSchema>;

export function serializePlanState(state: ShareablePlanState): URLSearchParams {
  const value = shareablePlanStateSchema.parse(state);
  const query = new URLSearchParams();
  if (value.venueFilters) {
    for (const [key, item] of Object.entries(value.venueFilters)) {
      if (item === undefined) continue;
      if (key === "maxRateInr") query.set("maxRate", String(item));
      else if (Array.isArray(item)) query.set(key, item.join(","));
      else query.set(key, String(item));
    }
  }
  if (value.comparisonIds) query.set("ids", value.comparisonIds.join(","));
  if (value.estimator) {
    for (const [key, item] of Object.entries(value.estimator))
      query.set(key, String(item));
  }
  if (value.travel) {
    for (const [key, item] of Object.entries(value.travel))
      query.set(key, String(item));
  }
  return query;
}

function queryObject(query: URLSearchParams): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  for (const [key, item] of query.entries()) {
    if (key === "categories" || key === "categories[]") {
      const items = item.split(",").filter(Boolean);
      const existing = value[key];
      value[key] = Array.isArray(existing) ? [...existing, ...items] : items;
    } else value[key] = item;
  }
  return value;
}

export function deserializeVenueFilters(query: URLSearchParams) {
  const object = queryObject(query);
  const venueFilterKeys = [
    "q",
    "city",
    "segment",
    "eventType",
    "eventDate",
    "minCapacity",
    "maxRate",
    "categories",
    "categories[]",
    "breakout",
    "minRooms",
    "rooms150",
    "needRooms",
    "sort",
    "page",
    "pageSize",
  ];
  return venueSearchQuerySchema.safeParse(
    Object.fromEntries(
      Object.entries(object).filter(([key]) => venueFilterKeys.includes(key)),
    ),
  );
}

export function deserializePlanState(query: URLSearchParams) {
  const object = queryObject(query);
  const comparison = object.ids;
  const venueFilterKeys = [
    "q",
    "city",
    "segment",
    "eventType",
    "eventDate",
    "minCapacity",
    "maxRate",
    "categories",
    "categories[]",
    "breakout",
    "minRooms",
    "rooms150",
    "needRooms",
    "sort",
    "page",
    "pageSize",
  ];
  const estimatorKeys = [
    "city",
    "cityTier",
    "segment",
    "venueCategory",
    "guests",
    "days",
    "roomNights",
    "guestRoomsNeeded",
    "cateringTier",
    "productionLevel",
    "indicativeRateInr",
    "roomRateInr",
  ];
  const travelKeys = [
    "origin",
    "destination",
    "delegates",
    "outOfTownPercent",
    "flightPercent",
    "railRoadPercent",
    "transferMode",
    "localShuttleDays",
  ];
  const pick = (keys: string[]) =>
    Object.fromEntries(
      Object.entries(object).filter(([key]) => keys.includes(key)),
    );
  const numberFields = (source: Record<string, unknown>, keys: string[]) => {
    const result = { ...source };
    for (const key of keys) {
      const value = result[key];
      if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value)) {
        result[key] = Number(value);
      }
    }
    return result;
  };
  const estimatorObject = numberFields(pick(estimatorKeys), [
    "guests",
    "days",
    "roomNights",
    "guestRoomsNeeded",
    "roomRateInr",
  ]);
  const estimatorSpecificKeys = estimatorKeys.filter(
    (key) => key !== "city" && key !== "segment",
  );
  const hasEstimatorValues = estimatorSpecificKeys.some(
    (key) => object[key] !== undefined,
  );
  const hasVenueSpecificFilters = venueFilterKeys.some(
    (key) => key !== "city" && key !== "segment" && object[key] !== undefined,
  );
  if (estimatorObject.indicativeRateInr === "null") {
    estimatorObject.indicativeRateInr = null;
  } else if (typeof estimatorObject.indicativeRateInr === "string") {
    const rate = estimatorObject.indicativeRateInr;
    if (/^\d+$/.test(rate)) estimatorObject.indicativeRateInr = Number(rate);
  }
  return shareablePlanStateSchema.safeParse({
    venueFilters:
      hasVenueSpecificFilters ||
      (!hasEstimatorValues &&
        (object.city !== undefined || object.segment !== undefined))
        ? pick(venueFilterKeys)
        : undefined,
    comparisonIds:
      typeof comparison === "string"
        ? comparison.split(",").filter(Boolean)
        : undefined,
    estimator:
      estimatorObject.guests !== undefined && estimatorObject.days !== undefined
        ? estimatorObject
        : undefined,
    travel:
      object.delegates !== undefined && object.destination !== undefined
        ? numberFields(pick(travelKeys), [
            "delegates",
            "outOfTownPercent",
            "flightPercent",
            "railRoadPercent",
            "localShuttleDays",
          ])
        : undefined,
  });
}

export function formatPlanRupees(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}
