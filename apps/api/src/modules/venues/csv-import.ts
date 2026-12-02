import {
  venueImportCsvHeaders,
  type VenueCsvImportPreviewRow,
} from "@evently/shared";

export type CsvImportRow = Record<
  (typeof venueImportCsvHeaders)[number],
  string
>;

export type CsvImportParseResult =
  | {
      type: "success";
      rows: Array<{ rowNumber: number; values: CsvImportRow }>;
    }
  | {
      type: "error";
      message: string;
    };

export function parseVenueCsv(text: string): CsvImportParseResult {
  if (text.includes("\u0000"))
    return {
      type: "error",
      message: "NUL control characters are not allowed.",
    };
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      if (field.length > 0)
        return { type: "error", message: "Malformed quoted CSV field." };
      quoted = true;
    } else if (char === ",") {
      record.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      record.push(field);
      field = "";
      records.push(record);
      record = [];
    } else {
      field += char;
    }
  }
  if (quoted)
    return { type: "error", message: "Unterminated quoted CSV field." };
  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  while (
    records.length > 0 &&
    records.at(-1)?.every((value) => value.trim() === "")
  ) {
    records.pop();
  }
  if (records.length === 0)
    return { type: "error", message: "CSV header is missing." };
  const firstRecord = records[0];
  if (!firstRecord) return { type: "error", message: "CSV header is missing." };
  const header = firstRecord.map((value) => value.trim());
  if (header.length !== venueImportCsvHeaders.length) {
    return {
      type: "error",
      message: `Expected exactly ${venueImportCsvHeaders.length} CSV columns.`,
    };
  }
  for (let index = 0; index < venueImportCsvHeaders.length; index += 1) {
    if (header[index] !== venueImportCsvHeaders[index]) {
      return {
        type: "error",
        message: `Invalid CSV header at column ${index + 1}: expected "${venueImportCsvHeaders[index]}".`,
      };
    }
  }
  if (records.length > 1001)
    return { type: "error", message: "CSV exceeds the 1000-row limit." };
  const rows: Array<{ rowNumber: number; values: CsvImportRow }> = [];
  for (let index = 1; index < records.length; index += 1) {
    const values = records[index];
    if (!values) continue;
    if (values.length !== venueImportCsvHeaders.length) {
      return {
        type: "error",
        message: `Row ${index + 1} has ${values.length} columns; expected exactly ${venueImportCsvHeaders.length}.`,
      };
    }
    rows.push({
      rowNumber: index + 1,
      values: Object.fromEntries(
        venueImportCsvHeaders.map((headerName, columnIndex) => [
          headerName,
          (values[columnIndex] ?? "")
            .replace(/[\u0001-\u001F\u007F]/g, "")
            .trim(),
        ]),
      ) as CsvImportRow,
    });
  }
  return { type: "success", rows };
}

export function csvPreviewCount(rows: VenueCsvImportPreviewRow[]): number {
  return rows.length;
}
