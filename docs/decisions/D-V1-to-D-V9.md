# VenueIQ Integration Defaults

These are the recommended defaults recorded in
`docs/CODEX_VENUEIQ_INTEGRATION_PLAN.md`. Owner approval is still required
where that plan explicitly asks for it.

| Decision | Default                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------ |
| D-V1     | Keep `/suppliers` as a thin, separately framed page over the existing service-listing endpoint.                    |
| D-V2     | Allow anonymous public venue pages; keep VenueIQ pages `noindex` until reviewed.                                   |
| D-V3     | Use placeholders by default; show hot-linked venue photos only when their license status is approved.              |
| D-V4     | Defer supplier/sample media storage and use placeholders until an owner decision.                                  |
| D-V5     | Do not add reduced placement; use existing visible/hidden moderation.                                              |
| D-V6     | Use Evently naming for the venue section.                                                                          |
| D-V7     | Keep sample data disabled in production unless `EVENTLY_ENABLE_SAMPLE_DATA` is explicitly enabled.                 |
| D-V8     | Ship CSV first; evaluate and obtain approval for an XLSX dependency before implementation.                         |
| D-V9     | Confirm Cvent retention terms with the owner; retain source-system identification so imported data can be removed. |

No new third-party dependencies are introduced by the VenueIQ integration.

## Phase close status

V0-V8 integration work is source-present and remains subject to the isolated
database verification gates documented in the phase plan. V9 is closed as a
deferred optional phase: D-V4 media storage, D-V5 reduced placement, and
quotations remain outside the approved implementation scope. No V9 migration
or dependency was added.
