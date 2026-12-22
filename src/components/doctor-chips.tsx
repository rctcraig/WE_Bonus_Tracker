"use client";

import clsx from "clsx";
import type { DoctorFractions } from "@/lib/doctor-days";
import type { DoctorFraction } from "@/lib/types";

type ChipDoctor = {
  id: string;
  shortName: string;
};

type DoctorChipsProps = {
  doctors: ChipDoctor[];
  value: DoctorFractions;
  // Omit (or set disabled) for a read-only display.
  onChange?: (next: DoctorFractions) => void;
  disabled?: boolean;
  // Names the day for screen readers, e.g. "Mon, Jan 4".
  dayLabel: string;
};

function describe(fraction: DoctorFraction) {
  return fraction === 1 ? "in" : fraction === 0.5 ? "half day" : "out";
}

// One chip per doctor. Tap a name to mark the doctor in or out; when they are
// in, the small "½" button switches between a full and a half day.
export function DoctorChips({
  doctors,
  value,
  onChange,
  disabled = false,
  dayLabel,
}: DoctorChipsProps) {
  const readOnly = disabled || !onChange;

  function set(doctorId: string, fraction: DoctorFraction) {
    onChange?.({ ...value, [doctorId]: fraction });
  }

  if (doctors.length === 0) {
    return <span className="text-xs text-muted">No doctors on the roster</span>;
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {doctors.map((doctor) => {
        const fraction = value[doctor.id] ?? 0;
        const chipClass = clsx(
          "inline-flex h-8 items-center overflow-hidden rounded-lg border text-xs font-semibold",
          fraction === 1 && "border-ink bg-ink text-white",
          fraction === 0.5 && "border-accent bg-[#e3f1ef] text-accent",
          fraction === 0 && "border-line bg-background text-muted",
        );
        const label = `${doctor.shortName}${fraction === 0.5 ? " ½" : ""}`;

        if (readOnly) {
          return (
            <span
              key={doctor.id}
              className={clsx(chipClass, "px-2.5", fraction === 0 && "line-through")}
              title={`${doctor.shortName}: ${describe(fraction)}`}
            >
              {label}
            </span>
          );
        }

        return (
          <span key={doctor.id} className={chipClass}>
            <button
              type="button"
              aria-pressed={fraction > 0}
              aria-label={`${doctor.shortName}, ${dayLabel}: ${describe(fraction)}`}
              onClick={() => set(doctor.id, fraction > 0 ? 0 : 1)}
              className={clsx(
                "h-full px-2.5 transition hover:opacity-80",
                fraction === 0 && "line-through",
              )}
            >
              {label}
            </button>
            {fraction > 0 ? (
              <button
                type="button"
                aria-pressed={fraction === 0.5}
                aria-label={`${doctor.shortName}, ${dayLabel}: half day`}
                title={fraction === 0.5 ? "Make it a full day" : "Make it a half day"}
                onClick={() => set(doctor.id, fraction === 0.5 ? 1 : 0.5)}
                className={clsx(
                  "h-full border-l px-1.5 transition hover:opacity-80",
                  fraction === 1 ? "border-white/30" : "border-accent/40",
                )}
              >
                ½
              </button>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}
