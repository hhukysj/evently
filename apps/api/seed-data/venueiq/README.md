# VenueIQ source data

These source files were supplied for the Evently VenueIQ integration and are
kept as source inputs for deterministic transformation/tests. They are not
database seeds and have not been loaded into any database.

- `hotels_with_halls.json`: venue records with nested hall/space records and
  source/provenance notes.
- `halls_flat.csv`: flat hall export supplied for later import/export work.
- `cvent_venue_data.json`: venue-level secondary-source records.
- `vendor_demo_seed.json`: category lists and explicitly fictional demo vendors.

The transform in `packages/shared/src/venueiq.ts` is pure and does not read
these files itself. The raw assets are loaded by tests or a future explicitly
authorized seed/import runner.

Do not treat source URLs, Cvent data, or image URLs as cleared for public
redistribution. Reuse rights and photo licensing must be reviewed first.
Photos are withheld from the normalized display URL unless the source record
explicitly marks the photo approved. Demo vendor source content is retained
only in the internal source record; the normalized sample seed is not
bookable and imports no reviews.
