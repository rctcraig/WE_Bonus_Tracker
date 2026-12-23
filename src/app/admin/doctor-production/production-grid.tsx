"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ClipboardEvent } from "react";
import {
  saveDoctorProduction,
  type DoctorProductionCell,
} from "@/app/admin/doctor-production/actions";
import { money, percent } from "@/lib/format";
import { MONTH_NAMES } from "@/lib/my-history";
import { parseMoneyInput } from "@/lib/validation";

export type GridDoctor = {
  id: string;
  name: string;
  // Shown under the name, e.g. "Last day Dec 10, 2026".
  note?: string;
};

type ProductionGridProps = {
  year: string;
  doctors: GridDoctor[];
  // Figures on record, keyed "doctorId|YYYY-MM", for this year and the last.
  figures: Record<string, number>;
  // S1P's official practice total by month ("YYYY-MM"), where the tracker has
  // one, to check the doctors' figures against.
  practiceTotals: Record<string, number>;
  // Months after this one ("YYYY-MM") cannot have a final figure yet.
  currentMonth: string;
};

type Status = { tone: "good" | "danger" | "neutral"; message: string } | null;

function cellKey(doctorId: string, month: string) {
  return `${doctorId}|${month}`;
}

function display(amount: number | undefined) {
  return amount === undefined
    ? ""
    : amount.toLocaleString("en-US", {
        minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
        maximumFractionDigits: 2,
      });
}

function signedMoney(value: number) {
  return `${value >= 0 ? "+" : "-"}${money(Math.abs(value))}`;
}

export function ProductionGrid({
  year,
  doctors,
  figures,
  practiceTotals,
  currentMonth,
}: ProductionGridProps) {
  const router = useRouter();
  const months = MONTH_NAMES.map(
    (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`,
  );
  const previousYear = String(Number(year) - 1);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      doctors.flatMap((doctor) =>
        months.map((month) => [
          cellKey(doctor.id, month),
          display(figures[cellKey(doctor.id, month)]),
        ]),
      ),
    ),
  );
  const [status, setStatus] = useState<Status>(null);
  const [isPending, startTransition] = useTransition();

  const parsed = (doctorId: string, month: string) =>
    parseMoneyInput(values[cellKey(doctorId, month)] ?? "");
  const amount = (doctorId: string, month: string) => {
    const value = parsed(doctorId, month);

    return typeof value === "number" ? value : undefined;
  };
  const changes: DoctorProductionCell[] = [];
  let invalid = 0;

  for (const doctor of doctors) {
    for (const month of months) {
      const value = parsed(doctor.id, month);

      if (value === "invalid") {
        invalid += 1;
        continue;
      }

      const before = figures[cellKey(doctor.id, month)];

      if ((value ?? undefined) !== before) {
        changes.push({ doctorId: doctor.id, month, amount: value });
      }
    }
  }

  function save() {
    if (invalid > 0) {
      setStatus({
        tone: "danger",
        message: `${invalid} ${invalid === 1 ? "figure is" : "figures are"} not a plain dollar amount. Fix the boxes outlined in red.`,
      });

      return;
    }

    setStatus(null);
    startTransition(async () => {
      const result = await saveDoctorProduction({
        year: Number(year),
        cells: changes,
      });

      setStatus({
        tone: result.ok ? "good" : "danger",
        message: result.message,
      });

      if (result.ok) {
        router.refresh();
      }
    });
  }

  // Pasting a row copied from the S1P report (or a spreadsheet) fills the
  // months across from the box it is pasted into. One doctor at a time: the
  // report's row order is not the roster's.
  function paste(
    event: ClipboardEvent<HTMLInputElement>,
    doctor: GridDoctor,
    monthIndex: number,
  ) {
    const text = event.clipboardData.getData("text");

    if (!/[\t\n\r]/.test(text.trim())) {
      return;
    }

    event.preventDefault();

    const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
    const cells = (lines[0] ?? "").split("\t").slice(0, 12 - monthIndex);

    setValues((current) => ({
      ...current,
      ...Object.fromEntries(
        cells.map((cell, offset) => [
          cellKey(doctor.id, months[monthIndex + offset]),
          cell.trim(),
        ]),
      ),
    }));
    setStatus({
      tone: "neutral",
      message: `Pasted ${cells.length} ${cells.length === 1 ? "month" : "months"} for ${doctor.name}, starting at ${MONTH_NAMES[monthIndex]}.${
        lines.length > 1
          ? " Only the first row was used; paste one doctor at a time."
          : ""
      } Check them, then save.`,
    });
  }

  const monthTotal = (month: string) =>
    doctors.reduce((sum, doctor) => sum + (amount(doctor.id, month) ?? 0), 0);
  const monthCount = (month: string) =>
    doctors.filter((doctor) => amount(doctor.id, month) !== undefined).length;

  return (
    <div>
      <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-center sm:justify-between">
        <p
          role="status"
          aria-live="polite"
          className={`text-sm font-medium ${
            status?.tone === "danger"
              ? "text-danger"
              : status?.tone === "good"
                ? "text-success"
                : "text-muted"
          }`}
        >
          {status?.message ??
            (changes.length > 0
              ? `${changes.length} unsaved ${changes.length === 1 ? "change" : "changes"}`
              : "No unsaved changes")}
        </p>
        <button
          type="button"
          onClick={save}
          disabled={isPending || changes.length === 0}
          className="h-10 shrink-0 rounded-lg bg-ink px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3a332b] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Saving" : `Save ${year}`}
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1620px] border-collapse text-sm">
          <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
            <tr>
              <th className="sticky left-0 z-10 bg-background px-4 py-3 font-semibold">
                Doctor
              </th>
              {MONTH_NAMES.map((name) => (
                <th key={name} className="px-1.5 py-3 text-right font-semibold">
                  {name.slice(0, 3)}
                </th>
              ))}
              <th className="px-4 py-3 text-right font-semibold">Total</th>
              <th className="px-4 py-3 text-right font-semibold">
                Against {previousYear}
              </th>
            </tr>
          </thead>
          <tbody>
            {doctors.map((doctor) => {
              const entered = months.filter(
                (month) => amount(doctor.id, month) !== undefined,
              );
              const total = entered.reduce(
                (sum, month) => sum + (amount(doctor.id, month) ?? 0),
                0,
              );
              // Like for like: only months both years have a figure for.
              const paired = entered.filter(
                (month) =>
                  figures[cellKey(doctor.id, `${previousYear}-${month.slice(5)}`)] !==
                  undefined,
              );
              const current = paired.reduce(
                (sum, month) => sum + (amount(doctor.id, month) ?? 0),
                0,
              );
              const previous = paired.reduce(
                (sum, month) =>
                  sum +
                  figures[cellKey(doctor.id, `${previousYear}-${month.slice(5)}`)],
                0,
              );

              return (
                <tr key={doctor.id} className="border-t border-line">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 whitespace-nowrap bg-panel px-4 py-2 text-left font-medium text-ink"
                  >
                    {doctor.name}
                    {doctor.note ? (
                      <span className="block text-xs font-normal text-muted">
                        {doctor.note}
                      </span>
                    ) : null}
                  </th>
                  {months.map((month, monthIndex) => {
                    const key = cellKey(doctor.id, month);
                    const future = month > currentMonth;
                    const bad = parsed(doctor.id, month) === "invalid";

                    return (
                      <td key={month} className="px-1.5 py-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`${doctor.name}, ${MONTH_NAMES[monthIndex]} ${year}`}
                          aria-invalid={bad}
                          disabled={future}
                          value={values[key] ?? ""}
                          onChange={(event) => {
                            // Any edit puts the unsaved count back on show.
                            setStatus(null);
                            setValues((existing) => ({
                              ...existing,
                              [key]: event.target.value,
                            }));
                          }}
                          onPaste={(event) => paste(event, doctor, monthIndex)}
                          className={`h-9 w-[5.5rem] rounded-lg border bg-white px-2 text-right font-mono text-sm text-ink disabled:bg-background disabled:text-muted ${
                            bad ? "border-danger" : "border-line"
                          }`}
                        />
                      </td>
                    );
                  })}
                  <td className="px-4 py-2 text-right font-mono font-semibold text-ink">
                    {entered.length > 0 ? money(total) : "-"}
                  </td>
                  <td className="px-4 py-2 text-right font-mono">
                    {paired.length > 0 ? (
                      <>
                        <span
                          className={
                            current >= previous ? "text-success" : "text-warning"
                          }
                        >
                          {signedMoney(current - previous)}
                          {previous > 0
                            ? ` (${current >= previous ? "+" : "-"}${percent(
                                Math.abs(((current - previous) / previous) * 100),
                              )})`
                            : ""}
                        </span>
                        <span className="block text-xs text-muted">
                          same {paired.length}{" "}
                          {paired.length === 1 ? "month" : "months"}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted">-</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="bg-background text-sm">
            <tr className="border-t border-line">
              <th
                scope="row"
                className="sticky left-0 z-10 whitespace-nowrap bg-background px-4 py-3 text-left font-semibold text-ink"
              >
                Doctors&apos; total
              </th>
              {months.map((month) => (
                <td
                  key={month}
                  className="px-1.5 py-3 pr-3.5 text-right font-mono text-ink"
                >
                  {monthCount(month) > 0 ? money(monthTotal(month)) : "-"}
                </td>
              ))}
              <td className="px-4 py-3 text-right font-mono font-semibold text-ink">
                {money(months.reduce((sum, month) => sum + monthTotal(month), 0))}
              </td>
              <td />
            </tr>
            <tr className="border-t border-line">
              <th
                scope="row"
                className="sticky left-0 z-10 whitespace-nowrap bg-background px-4 py-3 text-left font-semibold text-ink"
              >
                Practice total on record
                <span className="block text-xs font-normal text-muted">
                  S1P official, closed months
                </span>
              </th>
              {months.map((month) => {
                const practice = practiceTotals[month];
                const gap =
                  practice !== undefined && practice > 0 && monthCount(month) > 0
                    ? ((monthTotal(month) - practice) / practice) * 100
                    : undefined;

                return (
                  <td
                    key={month}
                    className="px-1.5 py-3 pr-3.5 text-right font-mono text-muted"
                  >
                    {practice === undefined ? "-" : money(practice)}
                    {gap !== undefined ? (
                      <span
                        className={`block text-xs ${
                          Math.abs(gap) > 2 ? "font-semibold text-warning" : ""
                        }`}
                      >
                        {gap >= 0 ? "+" : "-"}
                        {percent(Math.abs(gap))}
                        {Math.abs(gap) > 2 ? " check" : ""}
                      </span>
                    ) : null}
                  </td>
                );
              })}
              <td />
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
