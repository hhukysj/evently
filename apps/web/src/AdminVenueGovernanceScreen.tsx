import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { CurrentUser } from "./auth-api.js";
import {
  archiveAdminVenueHall,
  applyCsvVenueImport,
  applyCventImport,
  createAdminVenue,
  createAdminVenueHall,
  loadVenueGovernance,
  listCsvVenueImportBatches,
  previewCsvVenueImport,
  previewCventImport,
  reviewVenueClaim,
  restoreAdminVenueHall,
  updateAdminVenue,
  updateAdminVenueHall,
  updateVenueGovernance,
  undoCsvVenueImport,
} from "./venue-governance-api.js";
import type {
  AdminVenueClaimDto,
  AdminVenueDto,
  AdminVenueHallInput,
  AdminVenueInput,
  AdminVenueManagementDto,
  AdminVenueOverviewDto,
  AdminVenuePatch,
  CventImportPreviewDto,
  VenueCsvImportPreviewDto,
} from "@evently/shared";
import { venueImportCsvHeaders } from "@evently/shared";
import { AdminVenueHallEditor } from "./AdminVenueHallEditor.js";

type VenueForm = Pick<
  AdminVenueInput,
  | "name"
  | "city"
  | "area"
  | "category"
  | "guestRooms"
  | "adjacentHotelRooms"
  | "maxEventCapacity"
  | "indicativeRateInr"
  | "hasBreakoutRooms"
  | "hasOutdoorSpace"
  | "venueSummary"
>;

const emptyVenueForm: VenueForm = {
  name: "",
  city: "",
  area: "",
  category: "business_hotel",
  guestRooms: null,
  adjacentHotelRooms: null,
  maxEventCapacity: 0,
  indicativeRateInr: null,
  hasBreakoutRooms: null,
  hasOutdoorSpace: false,
  venueSummary: null,
};

function venueFormFromDto(venue: AdminVenueManagementDto): VenueForm {
  return {
    name: venue.name,
    city: venue.city,
    area: venue.area,
    category: venue.category,
    guestRooms: venue.guestRooms,
    adjacentHotelRooms: venue.adjacentHotelRooms,
    maxEventCapacity: venue.maxEventCapacity,
    indicativeRateInr: venue.indicativeRateInr,
    hasBreakoutRooms: venue.hasBreakoutRooms,
    hasOutdoorSpace: venue.hasOutdoorSpace,
    venueSummary: venue.venueSummary,
  };
}

export function AdminVenueGovernanceScreen({
  user,
}: {
  user: CurrentUser | null;
}) {
  const [claims, setClaims] = useState<AdminVenueClaimDto[]>([]);
  const [venues, setVenues] = useState<AdminVenueManagementDto[]>([]);
  const [overview, setOverview] = useState<AdminVenueOverviewDto | null>(null);
  const [preview, setPreview] = useState<CventImportPreviewDto | null>(null);
  const [csvPreview, setCsvPreview] = useState<VenueCsvImportPreviewDto | null>(
    null,
  );
  const [csvBatches, setCsvBatches] = useState<VenueCsvImportPreviewDto[]>([]);
  const [csvText, setCsvText] = useState("");
  const [csvFileName, setCsvFileName] = useState("venue-master.csv");
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [search, setSearch] = useState("");
  const [editingVenueId, setEditingVenueId] = useState("");
  const [venueForm, setVenueForm] = useState<VenueForm>(emptyVenueForm);
  const [venueFormError, setVenueFormError] = useState("");
  const [venueFormNotice, setVenueFormNotice] = useState("");
  const [governanceEdits, setGovernanceEdits] = useState<
    Record<
      string,
      {
        isFeatured: boolean;
        governanceStatus: AdminVenueDto["governanceStatus"];
        governanceNote: string | null;
      }
    >
  >({});

  const reload = useCallback(async () => {
    if (user?.role !== "admin") return;
    setLoading(true);
    setError("");
    try {
      const data = await loadVenueGovernance();
      const batches = await listCsvVenueImportBatches();
      setClaims(data.claims);
      setVenues(data.venues);
      setOverview(data.overview);
      setCsvBatches(batches);
      setGovernanceEdits(
        Object.fromEntries(
          data.venues.map((venue) => [
            venue.id,
            {
              isFeatured: venue.isFeatured,
              governanceStatus: venue.governanceStatus,
              governanceNote: venue.governanceNote,
            },
          ]),
        ),
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load venue governance.",
      );
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    if (user?.role !== "admin") return;
    let active = true;
    void Promise.resolve()
      .then(() =>
        Promise.all([loadVenueGovernance(), listCsvVenueImportBatches()]),
      )
      .then(([data, batches]) => {
        if (!active) return;
        setClaims(data.claims);
        setVenues(data.venues);
        setOverview(data.overview);
        setCsvBatches(batches);
        setGovernanceEdits(
          Object.fromEntries(
            data.venues.map((venue) => [
              venue.id,
              {
                isFeatured: venue.isFeatured,
                governanceStatus: venue.governanceStatus,
                governanceNote: venue.governanceNote,
              },
            ]),
          ),
        );
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load venue governance.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.role]);

  async function decideClaim(
    claim: AdminVenueClaimDto,
    status: "approved" | "rejected" | "revoked",
  ) {
    if (reviewNote.trim().length < 8) {
      setError("Enter a review note of at least eight characters first.");
      return;
    }
    setPendingId(claim.id);
    setError("");
    setNotice("");
    try {
      await reviewVenueClaim(claim.id, { status, reviewNote });
      setReviewNote("");
      setNotice("Venue claim review saved and supplier notified.");
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Claim review failed.",
      );
    } finally {
      setPendingId("");
    }
  }

  async function saveGovernance(venue: AdminVenueDto) {
    const edit = governanceEdits[venue.id];
    if (!edit) return;
    setPendingId(venue.id);
    setError("");
    setNotice("");
    try {
      await updateVenueGovernance(venue.id, edit);
      setNotice(`${venue.name} governance saved.`);
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Venue update failed.",
      );
    } finally {
      setPendingId("");
    }
  }

  function chooseVenueForEdit(venue: AdminVenueManagementDto) {
    setEditingVenueId(venue.id);
    setVenueForm(venueFormFromDto(venue));
    setVenueFormError("");
    setVenueFormNotice("");
  }

  async function saveVenueForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload: AdminVenueInput = {
      ...venueForm,
      venueSummary: venueForm.venueSummary?.trim() || null,
    };
    setPendingId("venue-form");
    setVenueFormError("");
    setVenueFormNotice("");
    try {
      if (!editingVenueId) {
        await createAdminVenue(payload);
        setVenueFormNotice("Venue created.");
      } else {
        const current = venues.find(({ id }) => id === editingVenueId);
        if (!current) {
          setVenueFormError("Select an existing venue before saving edits.");
          return;
        }
        const patch: AdminVenuePatch = {};
        if (payload.name !== current.name) patch.name = payload.name;
        if (payload.city !== current.city) patch.city = payload.city;
        if (payload.area !== current.area) patch.area = payload.area;
        if (payload.category !== current.category)
          patch.category = payload.category;
        if (payload.guestRooms !== current.guestRooms)
          patch.guestRooms = payload.guestRooms;
        if (payload.adjacentHotelRooms !== current.adjacentHotelRooms)
          patch.adjacentHotelRooms = payload.adjacentHotelRooms;
        if (payload.maxEventCapacity !== current.maxEventCapacity)
          patch.maxEventCapacity = payload.maxEventCapacity;
        if (payload.indicativeRateInr !== current.indicativeRateInr)
          patch.indicativeRateInr = payload.indicativeRateInr;
        if (payload.hasBreakoutRooms !== current.hasBreakoutRooms)
          patch.hasBreakoutRooms = payload.hasBreakoutRooms;
        if (payload.hasOutdoorSpace !== current.hasOutdoorSpace)
          patch.hasOutdoorSpace = payload.hasOutdoorSpace;
        if (payload.venueSummary !== current.venueSummary)
          patch.venueSummary = payload.venueSummary;
        if (Object.keys(patch).length === 0) {
          setVenueFormNotice("No venue fields changed.");
          return;
        }
        await updateAdminVenue(editingVenueId, patch);
        setVenueFormNotice("Venue changes saved.");
      }
      setEditingVenueId("");
      setVenueForm(emptyVenueForm);
      await reload();
    } catch (reason) {
      setVenueFormError(
        reason instanceof Error ? reason.message : "Venue save failed.",
      );
    } finally {
      setPendingId("");
    }
  }

  async function saveHall(
    venueId: string,
    hallId: string | undefined,
    input: AdminVenueHallInput,
  ) {
    setPendingId(hallId ?? `hall-${venueId}`);
    setError("");
    setNotice("");
    try {
      if (hallId) await updateAdminVenueHall(hallId, input);
      else await createAdminVenueHall(venueId, input);
      setNotice(hallId ? "Hall changes saved." : "Hall added.");
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Hall save failed.");
    } finally {
      setPendingId("");
    }
  }

  async function archiveHall(hallId: string) {
    if (
      !window.confirm(
        "Archive this hall? It will be removed from public results.",
      )
    ) {
      return;
    }
    setPendingId(hallId);
    setError("");
    setNotice("");
    try {
      await archiveAdminVenueHall(hallId);
      setNotice("Hall archived.");
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Hall archive failed.",
      );
    } finally {
      setPendingId("");
    }
  }

  async function restoreHall(hallId: string) {
    setPendingId(hallId);
    setError("");
    setNotice("");
    try {
      await restoreAdminVenueHall(hallId);
      setNotice("Hall restored.");
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Hall restore failed.",
      );
    } finally {
      setPendingId("");
    }
  }

  const visibleVenues = venues.filter((venue) => {
    const term = search.trim().toLocaleLowerCase();
    return (
      term === "" ||
      `${venue.name} ${venue.city} ${venue.area}`
        .toLocaleLowerCase()
        .includes(term)
    );
  });

  if (user?.role !== "admin") {
    return (
      <main className="page-shell">
        <h1>Admin access required</h1>
      </main>
    );
  }

  return (
    <main className="page-shell admin-venue-governance">
      <header className="page-heading">
        <p className="eyebrow">Admin console</p>
        <h1>Venue governance</h1>
        <p>
          Review supplier claims, manage catalog visibility, and cross-check
          Cvent source data.
        </p>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}
      {loading ? (
        <p role="status">Loading venue governance…</p>
      ) : (
        <>
          <section aria-labelledby="venue-overview-heading">
            <h2 id="venue-overview-heading">Venue overview</h2>
            {overview && (
              <dl className="admin-venue-overview">
                <div>
                  <dt>Venues</dt>
                  <dd>{overview.venues}</dd>
                </div>
                <div>
                  <dt>Visible halls</dt>
                  <dd>{overview.visibleHalls}</dd>
                </div>
                <div>
                  <dt>Hidden halls</dt>
                  <dd>{overview.hiddenHalls}</dd>
                </div>
                <div>
                  <dt>Flagged duplicates</dt>
                  <dd>{overview.flaggedDuplicates}</dd>
                </div>
                <div>
                  <dt>Cvent discrepancies</dt>
                  <dd>{overview.cventDiscrepancies}</dd>
                </div>
                <div>
                  <dt>Pending claims</dt>
                  <dd>{overview.pendingClaims}</dd>
                </div>
                <div>
                  <dt>Pending briefs</dt>
                  <dd>{overview.pendingBriefs}</dd>
                </div>
              </dl>
            )}
          </section>

          <section aria-labelledby="venue-management-heading">
            <h2 id="venue-management-heading">Venue and hall master</h2>
            <div className="button-row" aria-label="Download venue data">
              <a href="/api/v1/admin/venues/export?dataset=master&format=csv">
                Download master CSV
              </a>
              <a href="/api/v1/admin/venues/export?dataset=master&format=json">
                Download master JSON
              </a>
              <a href="/api/v1/admin/venues/export?dataset=cvent-audit&format=csv">
                Download Cvent audit CSV
              </a>
              <a href="/api/v1/admin/venues/export?dataset=cvent-audit&format=json">
                Download Cvent audit JSON
              </a>
            </div>
            <form
              className="admin-venue-editor"
              onSubmit={(event) => void saveVenueForm(event)}
            >
              <h3>{editingVenueId ? "Edit venue" : "Create venue"}</h3>
              <label>
                Venue name
                <input
                  required
                  maxLength={200}
                  value={venueForm.name}
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                City
                <input
                  required
                  maxLength={120}
                  value={venueForm.city}
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      city: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Area
                <input
                  required
                  maxLength={300}
                  value={venueForm.area}
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      area: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Category
                <select
                  value={venueForm.category}
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      category: event.target.value as VenueForm["category"],
                    }))
                  }
                >
                  <option value="five_star">Five star</option>
                  <option value="four_star">Four star</option>
                  <option value="business_hotel">Business hotel</option>
                  <option value="resort">Resort</option>
                </select>
              </label>
              <label>
                Guest rooms
                <input
                  type="number"
                  min="0"
                  value={venueForm.guestRooms ?? ""}
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      guestRooms:
                        event.target.value === ""
                          ? null
                          : Number(event.target.value),
                    }))
                  }
                />
              </label>
              <label>
                Adjacent hotel rooms
                <input
                  type="number"
                  min="0"
                  value={venueForm.adjacentHotelRooms ?? ""}
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      adjacentHotelRooms:
                        event.target.value === ""
                          ? null
                          : Number(event.target.value),
                    }))
                  }
                />
              </label>
              <label>
                Maximum event capacity
                <input
                  type="number"
                  min="0"
                  max="100000"
                  value={venueForm.maxEventCapacity ?? 0}
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      maxEventCapacity:
                        event.target.value === ""
                          ? 0
                          : Number(event.target.value),
                    }))
                  }
                />
              </label>
              <label>
                Indicative room rate (INR)
                <input
                  type="number"
                  min="0"
                  value={venueForm.indicativeRateInr ?? ""}
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      indicativeRateInr:
                        event.target.value === ""
                          ? null
                          : Number(event.target.value),
                    }))
                  }
                />
              </label>
              <label>
                Breakout rooms
                <select
                  value={
                    venueForm.hasBreakoutRooms === null
                      ? ""
                      : String(venueForm.hasBreakoutRooms)
                  }
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      hasBreakoutRooms:
                        event.target.value === ""
                          ? null
                          : event.target.value === "true",
                    }))
                  }
                >
                  <option value="">Unknown</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={venueForm.hasOutdoorSpace}
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      hasOutdoorSpace: event.target.checked,
                    }))
                  }
                />
                Has outdoor space
              </label>
              <label>
                Summary
                <textarea
                  maxLength={4000}
                  value={venueForm.venueSummary ?? ""}
                  onChange={(event) =>
                    setVenueForm((current) => ({
                      ...current,
                      venueSummary: event.target.value || null,
                    }))
                  }
                />
              </label>
              {venueFormError && (
                <p className="form-error" role="alert">
                  {venueFormError}
                </p>
              )}
              {venueFormNotice && (
                <p className="form-success" role="status">
                  {venueFormNotice}
                </p>
              )}
              <div className="button-row">
                <button disabled={pendingId !== ""} type="submit">
                  {pendingId === "venue-form" ? "Saving…" : "Save venue"}
                </button>
                {editingVenueId && (
                  <button
                    className="button-secondary"
                    type="button"
                    onClick={() => {
                      setEditingVenueId("");
                      setVenueForm(emptyVenueForm);
                    }}
                  >
                    Cancel edit
                  </button>
                )}
              </div>
            </form>
            <label>
              Search venues
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            {visibleVenues.map((venue) => (
              <article className="admin-queue-card" key={`manage-${venue.id}`}>
                <h3>
                  {venue.name} · {venue.city}
                </h3>
                <p>
                  {venue.area} · {venue.category} · {venue.halls.length} halls
                </p>
                <button
                  className="button-secondary"
                  type="button"
                  onClick={() => chooseVenueForEdit(venue)}
                >
                  Edit venue
                </button>
                <div className="admin-venue-halls">
                  <h4>Halls</h4>
                  {venue.halls.map((hall) =>
                    hall.archivedAt ? (
                      <div className="admin-venue-hall-archived" key={hall.id}>
                        <p>
                          {hall.hallKey} · {hall.name} · Archived
                        </p>
                        <button
                          className="button-secondary"
                          disabled={pendingId !== ""}
                          onClick={() => void restoreHall(hall.id)}
                          type="button"
                        >
                          Restore hall {hall.hallKey}
                        </button>
                      </div>
                    ) : (
                      <AdminVenueHallEditor
                        key={`${hall.id}-${JSON.stringify(hall)}`}
                        hall={hall}
                        pending={pendingId === hall.id}
                        onArchive={() => void archiveHall(hall.id)}
                        onSave={(input) => saveHall(venue.id, hall.id, input)}
                      />
                    ),
                  )}
                  <AdminVenueHallEditor
                    key={`new-${venue.id}`}
                    pending={pendingId === `hall-${venue.id}`}
                    onSave={(input) => saveHall(venue.id, undefined, input)}
                  />
                </div>
              </article>
            ))}
            {visibleVenues.length === 0 && <p>No venues match this search.</p>}
          </section>

          <section aria-labelledby="venue-claim-queue-heading">
            <h2 id="venue-claim-queue-heading">Venue claim review queue</h2>
            {claims.length === 0 ? (
              <p>No venue claims have been submitted.</p>
            ) : (
              claims.map((claim) => (
                <article className="admin-queue-card" key={claim.id}>
                  <h3>
                    {claim.venueName} · {claim.city}
                  </h3>
                  <p>
                    {claim.professionalName} ({claim.professionalSlug}) ·{" "}
                    {claim.businessRole}
                  </p>
                  {claim.verificationNote && (
                    <p>Supplier note: {claim.verificationNote}</p>
                  )}
                  {claim.reviewNote && <p>Review note: {claim.reviewNote}</p>}
                  <p>Status: {claim.status}</p>
                  <label>
                    Review note
                    <textarea
                      value={reviewNote}
                      maxLength={1000}
                      onChange={(event) => setReviewNote(event.target.value)}
                    />
                  </label>
                  {claim.status === "pending" && (
                    <div className="button-row">
                      <button
                        disabled={pendingId !== ""}
                        onClick={() => void decideClaim(claim, "approved")}
                      >
                        Approve claim
                      </button>
                      <button
                        className="button-secondary"
                        disabled={pendingId !== ""}
                        onClick={() => void decideClaim(claim, "rejected")}
                      >
                        Reject claim
                      </button>
                    </div>
                  )}
                  {claim.status === "approved" && (
                    <button
                      className="button-secondary"
                      disabled={pendingId !== ""}
                      onClick={() => void decideClaim(claim, "revoked")}
                    >
                      Revoke approval
                    </button>
                  )}
                </article>
              ))
            )}
          </section>

          <section aria-labelledby="venue-catalog-governance-heading">
            <h2 id="venue-catalog-governance-heading">
              Venue catalog governance
            </h2>
            {venues.map((venue) => {
              const edit = governanceEdits[venue.id];
              return (
                <article className="admin-queue-card" key={venue.id}>
                  <h3>
                    {venue.name} · {venue.city}
                  </h3>
                  <label>
                    Catalog status
                    <select
                      value={edit?.governanceStatus ?? venue.governanceStatus}
                      onChange={(event) =>
                        setGovernanceEdits((current) => ({
                          ...current,
                          [venue.id]: {
                            isFeatured:
                              current[venue.id]?.isFeatured ?? venue.isFeatured,
                            governanceStatus: event.target
                              .value as AdminVenueDto["governanceStatus"],
                            governanceNote:
                              current[venue.id]?.governanceNote ??
                              venue.governanceNote,
                          },
                        }))
                      }
                    >
                      <option value="active">Active</option>
                      <option value="hidden">Hidden</option>
                      <option value="flagged">Flagged</option>
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={edit?.isFeatured ?? venue.isFeatured}
                      onChange={(event) =>
                        setGovernanceEdits((current) => ({
                          ...current,
                          [venue.id]: {
                            isFeatured: event.target.checked,
                            governanceStatus:
                              current[venue.id]?.governanceStatus ??
                              venue.governanceStatus,
                            governanceNote:
                              current[venue.id]?.governanceNote ??
                              venue.governanceNote,
                          },
                        }))
                      }
                    />
                    Featured in recommended discovery
                  </label>
                  <label>
                    Governance note
                    <textarea
                      maxLength={1000}
                      value={edit?.governanceNote ?? ""}
                      onChange={(event) =>
                        setGovernanceEdits((current) => ({
                          ...current,
                          [venue.id]: {
                            isFeatured:
                              current[venue.id]?.isFeatured ?? venue.isFeatured,
                            governanceStatus:
                              current[venue.id]?.governanceStatus ??
                              venue.governanceStatus,
                            governanceNote: event.target.value || null,
                          },
                        }))
                      }
                    />
                  </label>
                  <button
                    disabled={pendingId !== ""}
                    onClick={() => void saveGovernance(venue)}
                  >
                    Save venue governance
                  </button>
                </article>
              );
            })}
          </section>

          <section aria-labelledby="csv-import-heading">
            <h2 id="csv-import-heading">38-column CSV bulk import</h2>
            <p>
              Upload a VenueIQ master export or paste CSV text. A preview
              performs no writes.
            </p>
            <a
              href={`data:text/csv;charset=utf-8,%EF%BB%BF${encodeURIComponent(venueImportCsvHeaders.join(","))}`}
              download="evently-venue-master-template.csv"
            >
              Download 38-column template
            </a>
            <label>
              CSV file
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  setCsvFileName(file.name);
                  void file
                    .text()
                    .then(setCsvText)
                    .catch(() =>
                      setError("Unable to read the selected CSV file."),
                    );
                }}
              />
            </label>
            <label>
              CSV text
              <textarea
                value={csvText}
                maxLength={5_242_880}
                onChange={(event) => setCsvText(event.target.value)}
              />
            </label>
            <div className="button-row">
              <button
                type="button"
                disabled={pendingId !== "" || csvText.trim() === ""}
                onClick={() => {
                  setPendingId("csv-preview");
                  setError("");
                  setNotice("");
                  void previewCsvVenueImport(csvFileName, csvText)
                    .then((result) => {
                      setCsvPreview(result);
                      if (result.status === "rejected") {
                        setError(
                          "The CSV was rejected. Review the header and row errors.",
                        );
                      }
                    })
                    .catch((reason: unknown) =>
                      setError(
                        reason instanceof Error
                          ? reason.message
                          : "CSV preview failed.",
                      ),
                    )
                    .finally(() => setPendingId(""));
                }}
              >
                Preview CSV import
              </button>
            </div>
            {csvPreview && (
              <div>
                <p>
                  Valid rows: {csvPreview.validRowCount}; row errors:{" "}
                  {csvPreview.rowErrorCount}; manual-edit conflicts:{" "}
                  {csvPreview.manualEditConflictCount}; protected fields:{" "}
                  {csvPreview.manualEditProtectedFieldCount}
                </p>
                {csvPreview.rowErrors.length > 0 && (
                  <ul>
                    {csvPreview.rowErrors.map((row) => (
                      <li key={`${row.rowNumber}-${row.message}`}>
                        Row {row.rowNumber}: {row.message}
                      </li>
                    ))}
                  </ul>
                )}
                {csvPreview.rows.length > 0 && (
                  <table>
                    <thead>
                      <tr>
                        <th>Row</th>
                        <th>Venue</th>
                        <th>Hall</th>
                        <th>Action</th>
                        <th>Protected fields</th>
                      </tr>
                    </thead>
                    <tbody>
                      {csvPreview.rows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td>{row.rowNumber}</td>
                          <td>{row.venueName}</td>
                          <td>{row.hallKey ?? "—"}</td>
                          <td>{row.action}</td>
                          <td>
                            {row.manualEditProtectedFields.join(", ") || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <button
                  type="button"
                  disabled={
                    pendingId !== "" ||
                    csvPreview.status !== "previewed" ||
                    csvPreview.validRowCount === 0
                  }
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Apply this validated CSV import transactionally?",
                      )
                    )
                      return;
                    setPendingId("csv-apply");
                    void applyCsvVenueImport(csvPreview.id)
                      .then((result) => {
                        setCsvPreview(result);
                        setNotice("CSV import applied.");
                        void reload();
                      })
                      .catch((reason: unknown) =>
                        setError(
                          reason instanceof Error
                            ? reason.message
                            : "CSV import failed.",
                        ),
                      )
                      .finally(() => setPendingId(""));
                  }}
                >
                  Confirm import
                </button>
              </div>
            )}
            <h3>Recent import batches</h3>
            {csvBatches.length === 0 ? (
              <p>No CSV import batches.</p>
            ) : (
              <ul>
                {csvBatches.map((batch) => (
                  <li key={batch.id}>
                    {batch.fileName} — {batch.status} — {batch.validRowCount}{" "}
                    valid / {batch.rowErrorCount} errors
                    {batch.status === "applied" && (
                      <button
                        type="button"
                        disabled={pendingId !== ""}
                        onClick={() => {
                          if (
                            !window.confirm(
                              "Undo this entire CSV import batch? Subsequent manual edits are preserved.",
                            )
                          )
                            return;
                          setPendingId(`csv-undo-${batch.id}`);
                          void undoCsvVenueImport(batch.id)
                            .then((result) => {
                              setNotice("CSV import batch undone.");
                              setCsvPreview(result);
                              void reload();
                            })
                            .catch((reason: unknown) =>
                              setError(
                                reason instanceof Error
                                  ? reason.message
                                  : "CSV undo failed.",
                              ),
                            )
                            .finally(() => setPendingId(""));
                        }}
                      >
                        Undo batch
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="cvent-import-heading">
            <h2 id="cvent-import-heading">Cvent cross-check and import</h2>
            <p>
              The bundled Cvent source contains venue-level metrics only; no
              hall-level records are imported.
            </p>
            <button
              disabled={pendingId !== ""}
              onClick={() => {
                setPendingId("cvent");
                setError("");
                setNotice("");
                void previewCventImport()
                  .then(setPreview)
                  .catch((reason: unknown) =>
                    setError(
                      reason instanceof Error
                        ? reason.message
                        : "Cvent preview failed.",
                    ),
                  )
                  .finally(() => setPendingId(""));
              }}
            >
              Preview Cvent differences
            </button>
            {preview && (
              <div>
                <p>
                  Preview {preview.id}: {preview.matchedVenueCount} of{" "}
                  {preview.sourceVenueCount} source venues matched;{" "}
                  {preview.matchedHallCount} halls matched.
                </p>
                <ul>
                  {preview.discrepancies
                    .filter(
                      (item) =>
                        item.status === "matched" &&
                        item.disagreedFields.length > 0,
                    )
                    .slice(0, 20)
                    .map((item) => (
                      <li key={item.legacyVenueIqId}>
                        {item.venueName}: {item.disagreedFields.join(", ")}
                      </li>
                    ))}
                </ul>
                <button
                  disabled={pendingId !== "" || preview.status !== "previewed"}
                  onClick={() => {
                    setPendingId("cvent");
                    setError("");
                    setNotice("");
                    void applyCventImport(preview.id)
                      .then((result) => {
                        setPreview(result);
                        setNotice(
                          `Cvent import applied to ${result.updatedVenueCount} venues.`,
                        );
                      })
                      .catch((reason: unknown) =>
                        setError(
                          reason instanceof Error
                            ? reason.message
                            : "Cvent import failed.",
                        ),
                      )
                      .finally(() => setPendingId(""));
                  }}
                >
                  Apply this preview
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
