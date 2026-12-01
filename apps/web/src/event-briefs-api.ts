import {
  adminEventBriefListResponseSchema,
  adminEventBriefStatusInputSchema,
  eventBriefCreateResultSchema,
  eventBriefDtoSchema,
  eventBriefListResponseSchema,
  type AdminEventBriefListQuery,
  type EventBriefAdminStatus,
  type EventBriefCreateInput,
  type EventBriefDto,
  type EventBriefListQuery,
  type EventBriefUpdateInput,
} from "@evently/shared";

export class EventBriefApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "EventBriefApiError";
  }
}

function apiMessage(body: unknown): string | undefined {
  if (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "object" &&
    body.error !== null &&
    "message" in body.error &&
    typeof body.error.message === "string"
  ) {
    return body.error.message;
  }
  return undefined;
}

async function readResponse<T>(
  response: Response,
  schema: { parse(value: unknown): T },
): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new EventBriefApiError(
      apiMessage(body) ?? "The event brief request could not be completed.",
      response.status,
    );
  }
  if (typeof body !== "object" || body === null || !("data" in body)) {
    throw new EventBriefApiError(
      "The server returned an invalid response.",
      response.status,
    );
  }
  try {
    return schema.parse(body.data);
  } catch {
    throw new EventBriefApiError(
      "The server returned an invalid response.",
      response.status,
    );
  }
}

async function csrfToken(): Promise<string> {
  const response = await fetch("/api/v1/auth/csrf", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new EventBriefApiError(
      apiMessage(body) ?? "Unable to prepare a secure request.",
      response.status,
    );
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("data" in body) ||
    typeof body.data !== "object" ||
    body.data === null ||
    !("csrfToken" in body.data) ||
    typeof body.data.csrfToken !== "string"
  ) {
    throw new EventBriefApiError("Unable to prepare a secure request.", 502);
  }
  return body.data.csrfToken;
}

async function mutate<T>(
  path: string,
  method: "POST" | "PATCH",
  payload: unknown,
  schema: { parse(value: unknown): T },
): Promise<T> {
  const token = await csrfToken();
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": token,
    },
    body: JSON.stringify(payload),
  });
  return readResponse(response, schema);
}

function paramsFor(query: EventBriefListQuery): URLSearchParams {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.status) params.set("status", query.status);
  return params;
}

export async function listEventBriefs(
  query: EventBriefListQuery,
  signal?: AbortSignal,
) {
  const response = await fetch(`/api/v1/event-briefs?${paramsFor(query)}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal,
  });
  return readResponse(response, eventBriefListResponseSchema);
}

export async function listAdminEventBriefs(
  query: AdminEventBriefListQuery,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.adminStatus) params.set("adminStatus", query.adminStatus);
  const response = await fetch(
    `/api/v1/admin/event-briefs?${params.toString()}`,
    {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal,
    },
  );
  return readResponse(response, adminEventBriefListResponseSchema);
}

export async function updateAdminEventBriefStatus(
  briefId: string,
  status: EventBriefAdminStatus,
) {
  const input = adminEventBriefStatusInputSchema.parse({ status });
  return mutate(
    `/api/v1/admin/event-briefs/${encodeURIComponent(briefId)}/status`,
    "POST",
    input,
    {
      parse(value: unknown) {
        if (
          typeof value !== "object" ||
          value === null ||
          !("eventBrief" in value)
        ) {
          throw new Error("Missing event brief");
        }
        return eventBriefDtoSchema.parse(value.eventBrief);
      },
    },
  );
}

export async function getEventBrief(
  briefId: string,
  signal?: AbortSignal,
): Promise<EventBriefDto> {
  const response = await fetch(
    `/api/v1/event-briefs/${encodeURIComponent(briefId)}`,
    {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal,
    },
  );
  const result = await readResponse(response, {
    parse(value: unknown) {
      if (
        typeof value !== "object" ||
        value === null ||
        !("eventBrief" in value)
      ) {
        throw new Error("Missing event brief");
      }
      return eventBriefDtoSchema.parse(value.eventBrief);
    },
  });
  return result;
}

export function createEventBrief(input: EventBriefCreateInput) {
  return mutate(
    "/api/v1/event-briefs",
    "POST",
    input,
    eventBriefCreateResultSchema,
  );
}

export async function updateEventBrief(
  briefId: string,
  input: EventBriefUpdateInput,
): Promise<EventBriefDto> {
  const result = await mutate(
    `/api/v1/event-briefs/${encodeURIComponent(briefId)}`,
    "PATCH",
    input,
    {
      parse(value: unknown) {
        if (
          typeof value !== "object" ||
          value === null ||
          !("eventBrief" in value)
        ) {
          throw new Error("Missing event brief");
        }
        return eventBriefDtoSchema.parse(value.eventBrief);
      },
    },
  );
  return result;
}

async function eventBriefAction(
  briefId: string,
  action: "submit" | "withdraw",
) {
  return mutate(
    `/api/v1/event-briefs/${encodeURIComponent(briefId)}/${action}`,
    "POST",
    {},
    {
      parse(value: unknown) {
        if (
          typeof value !== "object" ||
          value === null ||
          !("eventBrief" in value)
        ) {
          throw new Error("Missing event brief");
        }
        return eventBriefDtoSchema.parse(value.eventBrief);
      },
    },
  );
}

export const submitEventBrief = (briefId: string) =>
  eventBriefAction(briefId, "submit");

export const withdrawEventBrief = (briefId: string) =>
  eventBriefAction(briefId, "withdraw");
