import { useCallback, useEffect, useState } from "react";
import type { CurrentUser } from "./auth-api.js";
import {
  applyCventImport,
  loadVenueGovernance,
  previewCventImport,
  reviewVenueClaim,
  updateVenueGovernance,
} from "./venue-governance-api.js";
import type {
  AdminVenueClaimDto,
  AdminVenueDto,
  CventImportPreviewDto,
} from "@evently/shared";

export function AdminVenueGovernanceScreen({
  user,
}: {
  user: CurrentUser | null;
}) {
  const [claims, setClaims] = useState<AdminVenueClaimDto[]>([]);
  const [venues, setVenues] = useState<AdminVenueDto[]>([]);
  const [preview, setPreview] = useState<CventImportPreviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reviewNote, setReviewNote] = useState("");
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
      setClaims(data.claims);
      setVenues(data.venues);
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
      .then(loadVenueGovernance)
      .then((data) => {
        if (!active) return;
        setClaims(data.claims);
        setVenues(data.venues);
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
