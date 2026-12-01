import { useState, type FormEvent } from "react";
import type {
  AdminVenueHallInput,
  AdminVenueManagementDto,
} from "@evently/shared";

type HallNumericKey =
  | "lengthFt"
  | "widthFt"
  | "heightFt"
  | "areaSqFt"
  | "theatre"
  | "classroom"
  | "banquet"
  | "ushape"
  | "boardroom"
  | "conference"
  | "cluster"
  | "reception";

const hallNumberFields: { key: HallNumericKey; label: string; step: string }[] =
  [
    { key: "lengthFt", label: "Length (ft)", step: "0.01" },
    { key: "widthFt", label: "Width (ft)", step: "0.01" },
    { key: "heightFt", label: "Height (ft)", step: "0.01" },
    { key: "areaSqFt", label: "Area (sq ft)", step: "0.01" },
    { key: "theatre", label: "Theatre capacity", step: "1" },
    { key: "classroom", label: "Classroom capacity", step: "1" },
    { key: "banquet", label: "Banquet capacity", step: "1" },
    { key: "ushape", label: "U-shape capacity", step: "1" },
    { key: "boardroom", label: "Boardroom capacity", step: "1" },
    { key: "conference", label: "Conference capacity", step: "1" },
    { key: "cluster", label: "Cluster capacity", step: "1" },
    { key: "reception", label: "Reception capacity", step: "1" },
  ];

function hallFormFromDto(
  hall?: AdminVenueManagementDto["halls"][number],
): AdminVenueHallInput {
  return {
    name: hall?.name ?? "",
    lengthFt: hall?.lengthFt ?? null,
    widthFt: hall?.widthFt ?? null,
    heightFt: hall?.heightFt ?? null,
    areaSqFt: hall?.areaSqFt ?? null,
    theatre: hall?.theatre ?? null,
    classroom: hall?.classroom ?? null,
    banquet: hall?.banquet ?? null,
    ushape: hall?.ushape ?? null,
    boardroom: hall?.boardroom ?? null,
    conference: hall?.conference ?? null,
    cluster: hall?.cluster ?? null,
    reception: hall?.reception ?? null,
    level: hall?.level ?? null,
    divisibilityNote: hall?.divisibilityNote ?? null,
    spaceType: hall?.spaceType ?? "hall",
    hallSourceUrl: hall?.hallSourceUrl ?? null,
  };
}

export function AdminVenueHallEditor({
  hall,
  pending,
  onSave,
  onArchive,
}: {
  hall?: AdminVenueManagementDto["halls"][number];
  pending: boolean;
  onSave: (input: AdminVenueHallInput) => Promise<void>;
  onArchive?: () => void;
}) {
  const [form, setForm] = useState<AdminVenueHallInput>(() =>
    hallFormFromDto(hall),
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void onSave(form);
  }

  return (
    <details className="admin-venue-hall-editor">
      <summary>
        {hall ? `${hall.hallKey} · ${hall.name}` : "Add a hall"}
      </summary>
      <form onSubmit={submit}>
        <label>
          Hall name
          <input
            required
            maxLength={240}
            value={form.name}
            onChange={(event) =>
              setForm((current) => ({ ...current, name: event.target.value }))
            }
          />
        </label>
        <div className="admin-venue-number-grid">
          {hallNumberFields.map(({ key, label, step }) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min="0"
                step={step}
                value={form[key] ?? ""}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    [key]:
                      event.target.value === ""
                        ? null
                        : Number(event.target.value),
                  }))
                }
              />
            </label>
          ))}
        </div>
        <label>
          Level
          <input
            maxLength={120}
            value={form.level ?? ""}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                level: event.target.value || null,
              }))
            }
          />
        </label>
        <label>
          Space type
          <select
            value={form.spaceType ?? "hall"}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                spaceType: event.target
                  .value as AdminVenueHallInput["spaceType"],
              }))
            }
          >
            <option value="hall">Hall</option>
            <option value="outdoor_flexible">Outdoor/flexible</option>
            <option value="prefunction_not_independent">
              Prefunction, not independent
            </option>
          </select>
        </label>
        <label>
          Divisibility notes
          <textarea
            maxLength={2000}
            value={form.divisibilityNote ?? ""}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                divisibilityNote: event.target.value || null,
              }))
            }
          />
        </label>
        <label>
          Hall source URL (HTTPS)
          <input
            type="url"
            value={form.hallSourceUrl ?? ""}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                hallSourceUrl: event.target.value || null,
              }))
            }
          />
        </label>
        <button disabled={pending} type="submit">
          {pending ? "Saving…" : hall ? "Save hall changes" : "Add hall"}
        </button>
        {hall && onArchive && (
          <button
            className="button-secondary"
            disabled={pending}
            onClick={onArchive}
            type="button"
          >
            Archive hall {hall.hallKey}
          </button>
        )}
        {hall && (
          <p className="muted">
            Manual edits clear the prior verification timestamp and are marked
            as manually edited.
          </p>
        )}
      </form>
    </details>
  );
}
