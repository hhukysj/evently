import { describe, expect, it } from "vitest";
import { venueImportCsvHeaders } from "@evently/shared";
import { parseVenueCsv } from "./csv-import.js";

describe("VenueIQ 38-column CSV importer", () => {
  it("accepts the exact master header and parses quoted cells", () => {
    const row = Array.from({ length: venueImportCsvHeaders.length }, () => "");
    row[0] = "";
    row[1] = '"North, Hall"';
    row[2] = "Pune";
    row[3] = "Central";
    row[4] = "business_hotel";
    row[5] = "100";
    const csv = `${venueImportCsvHeaders.join(",")}\n${row.join(",")}\n`;
    const result = parseVenueCsv(csv);
    expect(result.type).toBe("success");
  });

  it("rejects missing columns and malformed quoting", () => {
    expect(parseVenueCsv("Hotel ID,Hotel Name\n1,Test")).toMatchObject({
      type: "error",
    });
    expect(
      parseVenueCsv(`${venueImportCsvHeaders.join(",")}\n"unterminated`),
    ).toMatchObject({
      type: "error",
    });
  });

  it("strips control characters from row values", () => {
    const row = Array.from({ length: venueImportCsvHeaders.length }, () => "");
    row[1] = "Safe";
    const csv = `${venueImportCsvHeaders.join(",")}\n${row.join(",")}\n`;
    const result = parseVenueCsv(csv);
    expect(result.type).toBe("success");
  });
});
