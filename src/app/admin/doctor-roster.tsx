"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteDoctor, saveDoctor } from "@/app/admin/doctor-actions";
import { toDoctorFraction } from "@/lib/doctor-days";
import { compactDate } from "@/lib/format";
import type { Doctor, DoctorFraction } from "@/lib/types";

export type RosterLogin = {
  userId: string;
  name: string;
};

type DoctorRosterProps = {
  doctors: Doctor[];
  // Contract years to show, e.g. this year and next.
  years: number[];
  // Practice users a doctor can be linked to.
  logins: RosterLogin[];
};

type DoctorDraft = {
  fullName: string;
  shortName: string;
  sortOrder: string;
  firstDay: string;
  lastDay: string;
  usualDays: DoctorFraction[];
  contracts: Record<number, string>;
  userId: string;
  personalTrackingEnabled: boolean;
};

const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const inputClass =
  "mt-2 h-10 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink";

function draftFor(doctor: Doctor | undefined, years: number[], order: number) {
  return {
    fullName: doctor?.fullName ?? "",
    shortName: doctor?.shortName ?? "",
    sortOrder: String(doctor?.sortOrder ?? order),
    firstDay: doctor?.firstDay ?? "",
    lastDay: doctor?.lastDay ?? "",
    usualDays: doctor ? [...doctor.usualDays] : [1, 1, 1, 1, 0],
    contracts: Object.fromEntries(
      years.map((year) => [
        year,
        doctor?.contractedDays[String(year)]?.toString() ?? "",
      ]),
    ),
    userId: doctor?.linkedUserId ?? "",
    personalTrackingEnabled: doctor?.personalTrackingEnabled ?? false,
  } satisfies DoctorDraft;
}

function usualWeekSummary(doctor: Doctor) {
  const days = doctor.usualDays
    .map((fraction, index) =>
      fraction === 0
        ? null
        : `${weekdayLabels[index]}${fraction === 0.5 ? " ½" : ""}`,
    )
    .filter(Boolean);

  return days.length > 0 ? days.join(", ") : "No usual days";
}

function workingRange(doctor: Doctor) {
  if (doctor.firstDay && doctor.lastDay) {
    return `${compactDate(doctor.firstDay)}, ${doctor.firstDay.slice(0, 4)} to ${compactDate(doctor.lastDay)}, ${doctor.lastDay.slice(0, 4)}`;
  }

  if (doctor.lastDay) {
    return `Last day ${compactDate(doctor.lastDay)}, ${doctor.lastDay.slice(0, 4)}`;
  }

  if (doctor.firstDay) {
    return `From ${compactDate(doctor.firstDay)}, ${doctor.firstDay.slice(0, 4)}`;
  }

  return "Current";
}

function DoctorForm({
  doctor,
  years,
  logins,
  nextOrder,
  onDone,
}: {
  doctor?: Doctor;
  years: number[];
  logins: RosterLogin[];
  nextOrder: number;
  onDone: (message?: string) => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<DoctorDraft>(() =>
    draftFor(doctor, years, nextOrder),
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function update<Field extends keyof DoctorDraft>(
    field: Field,
    value: DoctorDraft[Field],
  ) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await saveDoctor({
        id: doctor?.id,
        fullName: draft.fullName,
        shortName: draft.shortName,
        sortOrder: Number(draft.sortOrder),
        firstDay: draft.firstDay || null,
        lastDay: draft.lastDay || null,
        usualDays: draft.usualDays,
        contracts: years.map((year) => ({
          year,
          days:
            draft.contracts[year].trim() === ""
              ? null
              : Number(draft.contracts[year]),
        })),
        userId: draft.userId || null,
        personalTrackingEnabled: draft.personalTrackingEnabled,
      });

      if (result.ok) {
        router.refresh();
        onDone(result.message);
      } else {
        setError(result.message);
      }
    });
  }

  return (
    <div className="rounded-lg border border-line bg-background p-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-medium text-ink">
          Full name
          <input
            type="text"
            value={draft.fullName}
            placeholder="Dr. Jane Smith"
            onChange={(event) => update("fullName", event.target.value)}
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium text-ink">
          Short name
          <input
            type="text"
            value={draft.shortName}
            maxLength={16}
            placeholder="Smith"
            onChange={(event) => update("shortName", event.target.value)}
            className={inputClass}
          />
          <span className="mt-1 block text-xs font-normal text-muted">
            Shown on the day chips.
          </span>
        </label>
        <label className="text-sm font-medium text-ink">
          First day
          <input
            type="date"
            value={draft.firstDay}
            onChange={(event) => update("firstDay", event.target.value)}
            className={inputClass}
          />
          <span className="mt-1 block text-xs font-normal text-muted">
            Blank if already here.
          </span>
        </label>
        <label className="text-sm font-medium text-ink">
          Last day
          <input
            type="date"
            value={draft.lastDay}
            onChange={(event) => update("lastDay", event.target.value)}
            className={inputClass}
          />
          <span className="mt-1 block text-xs font-normal text-muted">
            Blank while they work here.
          </span>
        </label>
      </div>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-ink">Usual week</legend>
        <p className="text-xs text-muted">
          Pre-fills a new month&apos;s plan. Fridays on a rotation are easiest
          left off and ticked in Setup.
        </p>
        <div className="mt-2 grid grid-cols-5 gap-2 sm:max-w-xl">
          {weekdayLabels.map((label, index) => (
            <label key={label} className="text-xs font-medium text-muted">
              {label}
              <select
                value={draft.usualDays[index]}
                onChange={(event) =>
                  update(
                    "usualDays",
                    draft.usualDays.map((fraction, day) =>
                      day === index
                        ? toDoctorFraction(event.target.value)
                        : fraction,
                    ),
                  )
                }
                className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-2 text-sm text-ink"
              >
                <option value={1}>Full</option>
                <option value={0.5}>Half</option>
                <option value={0}>Off</option>
              </select>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {years.map((year) => (
          <label key={year} className="text-sm font-medium text-ink">
            {year} contracted days
            <input
              type="number"
              min="0"
              max="366"
              step="0.5"
              value={draft.contracts[year]}
              placeholder="Not set"
              onChange={(event) =>
                update("contracts", {
                  ...draft.contracts,
                  [year]: event.target.value,
                })
              }
              className={`${inputClass} text-right font-mono`}
            />
          </label>
        ))}
        <label className="text-sm font-medium text-ink">
          Order
          <input
            type="number"
            step="1"
            value={draft.sortOrder}
            onChange={(event) => update("sortOrder", event.target.value)}
            className={`${inputClass} text-right font-mono`}
          />
          <span className="mt-1 block text-xs font-normal text-muted">
            Lower numbers show first.
          </span>
        </label>
      </div>

      <fieldset className="mt-4 border-t border-line pt-4">
        <legend className="sr-only">Login and My numbers</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-ink">
            Login
            <select
              value={draft.userId}
              onChange={(event) => {
                const userId = event.target.value;
                setDraft((current) => ({
                  ...current,
                  userId,
                  personalTrackingEnabled: userId
                    ? current.personalTrackingEnabled
                    : false,
                }));
              }}
              className={inputClass}
            >
              <option value="">Not linked</option>
              {logins.map((login) => (
                <option key={login.userId} value={login.userId}>
                  {login.name}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs font-normal text-muted">
              The account this doctor signs in with, whatever its role.
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm font-medium text-ink sm:pt-7">
            <input
              type="checkbox"
              checked={draft.personalTrackingEnabled}
              disabled={!draft.userId}
              onChange={(event) =>
                update("personalTrackingEnabled", event.target.checked)
              }
              className="mt-0.5 h-4 w-4"
            />
            <span>
              My numbers
              <span className="mt-1 block text-xs font-normal text-muted">
                Lets this doctor keep their own production figures on a page
                only they can open. No one else, including admins, can see
                what they enter.
              </span>
            </span>
          </label>
        </div>
      </fieldset>

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-[#f3bbb5] bg-[#fff0ee] px-3 py-2 text-sm font-medium text-danger"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={submit}
          disabled={isPending}
          className="h-10 rounded-lg bg-ink px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3a332b] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Saving" : doctor ? "Save doctor" : "Add doctor"}
        </button>
        <button
          type="button"
          onClick={() => onDone()}
          disabled={isPending}
          className="h-10 rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink transition hover:bg-background"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export function DoctorRoster({ doctors, years, logins }: DoctorRosterProps) {
  const loginName = new Map(logins.map((login) => [login.userId, login.name]));
  const router = useRouter();
  // "new" while adding, a doctor id while editing, null when closed.
  const [editing, setEditing] = useState<string | null>(null);
  const [status, setStatus] = useState<{
    tone: "good" | "danger";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const nextOrder =
    doctors.reduce((max, doctor) => Math.max(max, doctor.sortOrder), 0) + 1;

  function closeForm(message?: string) {
    setEditing(null);

    if (message) {
      setStatus({ tone: "good", message });
    }
  }

  function remove(doctor: Doctor) {
    if (!window.confirm(`Remove ${doctor.fullName} from the roster?`)) {
      return;
    }

    startTransition(async () => {
      const result = await deleteDoctor(doctor.id);

      setStatus({
        tone: result.ok ? "good" : "danger",
        message: result.message,
      });

      if (result.ok) {
        router.refresh();
      }
    });
  }

  return (
    <div className="mt-5 space-y-3">
      <div role="status" aria-live="polite">
        {status ? (
          <p
            className={
              status.tone === "good"
                ? "rounded-lg border border-[#b6d8c4] bg-[#edf7f0] px-3 py-2 text-sm font-medium text-success"
                : "rounded-lg border border-[#f3bbb5] bg-[#fff0ee] px-3 py-2 text-sm font-medium text-danger"
            }
          >
            {status.message}
          </p>
        ) : null}
      </div>

      {doctors.length === 0 && editing !== "new" ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-3 text-sm text-muted">
          No doctors yet. Add each doctor to plan months and confirm attendance
          doctor by doctor.
        </p>
      ) : null}

      {doctors.map((doctor) =>
        editing === doctor.id ? (
          <DoctorForm
            key={doctor.id}
            doctor={doctor}
            years={years}
            logins={logins}
            nextOrder={nextOrder}
            onDone={closeForm}
          />
        ) : (
          <div
            key={doctor.id}
            className="flex flex-col gap-3 rounded-lg border border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="font-semibold text-ink">
                {doctor.fullName}{" "}
                <span className="font-normal text-muted">
                  ({doctor.shortName})
                </span>
              </p>
              <p className="mt-1 text-sm text-muted">
                {usualWeekSummary(doctor)} · {workingRange(doctor)}
              </p>
              <p className="mt-1 text-sm text-muted">
                {years
                  .map((year) => {
                    const days = doctor.contractedDays[String(year)];

                    return `${year}: ${
                      days === undefined ? "no contract days set" : `${days} days`
                    }`;
                  })
                  .join(" · ")}
              </p>
              <p className="mt-1 text-sm text-muted">
                {doctor.linkedUserId
                  ? `Login: ${loginName.get(doctor.linkedUserId) ?? "former user"} · My numbers ${
                      doctor.personalTrackingEnabled ? "on" : "off"
                    }`
                  : "No login linked"}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => {
                  setStatus(null);
                  setEditing(doctor.id);
                }}
                className="flex h-10 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-sm font-semibold text-ink transition hover:bg-background"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => remove(doctor)}
                disabled={isPending}
                aria-label={`Remove ${doctor.fullName}`}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-muted transition hover:bg-background hover:text-danger disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ),
      )}

      {editing === "new" ? (
        <DoctorForm
          years={years}
          logins={logins}
          nextOrder={nextOrder}
          onDone={closeForm}
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setStatus(null);
            setEditing("new");
          }}
          className="flex h-10 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-sm font-semibold text-ink shadow-sm transition hover:bg-background"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add doctor
        </button>
      )}
    </div>
  );
}
