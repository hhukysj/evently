import {
  type AdminEventBriefListQuery,
  type EventBriefAdminStatus,
  eventBriefDtoSchema,
  type EventBriefCreateInput,
  type EventBriefDto,
  type EventBriefListQuery,
  type EventBriefUpdateInput,
  type PublicVenueCard,
} from "@evently/shared";
import type { VenueService } from "../venues/service.js";
import type {
  EventBriefAggregate,
  EventBriefResult,
  PostgresEventBriefRepository,
  AdminEventBriefResult,
} from "./repository.js";

type EventBriefServiceResult =
  | { type: "success"; value: EventBriefDto }
  | {
      type: "missing" | "conflict" | "unavailable_venue" | "ineligible";
    };

function iso(value: Date | null): string | null {
  return value?.toISOString() ?? null;
}

export class EventBriefService {
  constructor(
    private readonly repository: PostgresEventBriefRepository,
    private readonly venueService: VenueService,
  ) {}

  private async toDto(aggregate: EventBriefAggregate): Promise<EventBriefDto> {
    const venues = await Promise.all(
      aggregate.venues.map(async (item) => {
        const detail = await this.venueService.find(item.venueId);
        let venue: PublicVenueCard | null = null;
        if (detail) {
          const { halls, ...card } = detail;
          void halls;
          venue = card;
        }
        const hasResponse =
          item.responseAt !== null ||
          item.quoteAmountInr !== null ||
          item.responseNote !== null;
        return {
          venueId: item.venueId,
          sortOrder: item.sortOrder,
          status: item.status,
          statusUpdatedAt: item.statusUpdatedAt.toISOString(),
          venue,
          response: hasResponse
            ? {
                amountInr: item.quoteAmountInr,
                note: item.responseNote,
                receivedAt: iso(item.responseAt),
              }
            : null,
        };
      }),
    );
    const brief = aggregate.brief;
    return eventBriefDtoSchema.parse({
      id: brief.id,
      title: brief.eventName,
      segment: brief.segment,
      eventType: brief.eventType,
      city: brief.city,
      eventDate: brief.eventDate,
      timezone: brief.timezone,
      dateFlexible: brief.dateFlexible,
      delegateCount: brief.expectedGuests,
      guestRoomsNeeded: brief.guestRoomsNeeded,
      roomNights: brief.roomNights,
      budgetInr: brief.budgetInr,
      cateringPreference: brief.cateringPreference,
      avRequirements: brief.avRequirements,
      notes: brief.notes,
      status: brief.status,
      adminStatus: brief.adminStatus,
      submittedAt: iso(brief.submittedAt),
      withdrawnAt: iso(brief.withdrawnAt),
      createdAt: brief.createdAt.toISOString(),
      updatedAt: brief.updatedAt.toISOString(),
      venues,
    });
  }

  private async mapResult(
    result: EventBriefResult,
  ): Promise<EventBriefServiceResult> {
    return result.type === "success"
      ? { type: "success", value: await this.toDto(result.value) }
      : result;
  }

  private async mapAdminResult(
    result: AdminEventBriefResult,
  ): Promise<EventBriefServiceResult> {
    return result.type === "success"
      ? { type: "success", value: await this.toDto(result.value) }
      : result;
  }

  async listAdmin(query: AdminEventBriefListQuery) {
    const page = await this.repository.listAdmin(query);
    return {
      eventBriefs: await Promise.all(
        page.items.map((item) => this.toDto(item)),
      ),
      total: page.total,
    };
  }

  async findAdmin(briefId: string) {
    const result = await this.repository.findAdmin(briefId);
    return result ? this.toDto(result) : undefined;
  }

  async updateAdminStatus(
    actorId: string,
    briefId: string,
    status: EventBriefAdminStatus,
  ) {
    return this.mapAdminResult(
      await this.repository.updateAdminStatus(actorId, briefId, status),
    );
  }

  async create(
    customerId: string,
    input: EventBriefCreateInput,
  ): Promise<
    | { type: "created" | "replayed"; value: EventBriefDto }
    | { type: "idempotency_conflict" | "unavailable_venue" }
  > {
    const result = await this.repository.create(customerId, input);
    if (result.type === "idempotency_conflict") return result;
    if (result.type === "unavailable_venue") return result;
    return { type: result.type, value: await this.toDto(result.value) };
  }

  async list(customerId: string, query: EventBriefListQuery) {
    const page = await this.repository.list(customerId, query);
    return {
      eventBriefs: await Promise.all(
        page.items.map((item) => this.toDto(item)),
      ),
      total: page.total,
    };
  }

  async find(customerId: string, briefId: string) {
    const result = await this.repository.find(customerId, briefId);
    return result ? this.toDto(result) : undefined;
  }

  async updateDraft(
    customerId: string,
    briefId: string,
    input: EventBriefUpdateInput,
  ) {
    return this.mapResult(
      await this.repository.updateDraft(customerId, briefId, input),
    );
  }

  async submit(customerId: string, briefId: string) {
    return this.mapResult(await this.repository.submit(customerId, briefId));
  }

  async withdraw(customerId: string, briefId: string) {
    return this.mapResult(await this.repository.withdraw(customerId, briefId));
  }
}
