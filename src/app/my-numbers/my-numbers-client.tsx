"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  deleteAllMyNumbers,
  saveMyGoals,
  saveMyMonth,
} from "@/app/my-numbers/actions";
import { fullDate, money } from "@/lib/format";

export type MyDayRow = {
  date: string;
  amount?: number;
  // What the practice's attendance record says about that day, as a hint.
  attendance?: string;
};

type MyNumbersClientProps = {
  year: string;
  month: string;
  monthOptions: { month: string; label: string }[];
  days: MyDayRow[];
  monthTotal?: number;
  // S1P's final figure for the month, once an admin has entered it. It is the
  // figure the page uses, whatever is entered here.
  officialTotal?: number;
  goals?: { staffGoal?: number; masterGoal?: number };
  // Figures worth having in view when choosing a goal, already worded.
  goalReference?: string;
  // Whether to offer the second goal; hidden from logins that cannot see the
  // master budget anywhere else.
  showMasterGoal: boolean;
};

type Status = { tone: "good" | "danger"; message: string } | null;

const inputClass =
  "h-10 w-36 rounded-lg border border-line bg-white px-3 text-right font-mono text-ink";

function toInput(value: number | undefined) {
  return value === undefined ? "" : String(value);
}

function toAmount(value: string) {
  return value.trim() === "" ? null : Number(value);
}

function StatusLine({ status }: { status: Status }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={
        status?.tone === "danger"
          ? "text-sm font-medium text-danger"
          : "text-sm font-medium text-success"
      }
    >
      {status?.message ?? ""}
    </p>
  );
}

export function MyNumbersClient({
  year,
  month,
  monthOptions,
  days,
  monthTotal,
  officialTotal,
  goals,
  goalReference,
  showMasterGoal,
}: MyNumbersClientProps) {
  const router = useRouter();
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(days.map((day) => [day.date, toInput(day.amount)])),
  );
  const [total, setTotal] = useState(toInput(monthTotal));
  const [staffGoal, setStaffGoal] = useState(toInput(goals?.staffGoal));
  const [masterGoal, setMasterGoal] = useState(toInput(goals?.masterGoal));
  const [monthStatus, setMonthStatus] = useState<Status>(null);
  const [goalStatus, setGoalStatus] = useState<Status>(null);
  const [removeStatus, setRemoveStatus] = useState<Status>(null);
  const [isPending, startTransition] = useTransition();
  const dailySum = Object.values(amounts).reduce(
    (sum, value) => sum + (Number(value) || 0),
    0,
  );
  const daysEntered = Object.values(amounts).filter(
    (value) => value.trim() !== "",
  ).length;

  function saveMonth() {
    setMonthStatus(null);
    startTransition(async () => {
      const result = await saveMyMonth({
        month,
        daily: days.map((day) => ({
          date: day.date,
          amount: toAmount(amounts[day.date] ?? ""),
        })),
        monthTotal: toAmount(total),
      });

      setMonthStatus({
        tone: result.ok ? "good" : "danger",
        message: result.message,
      });

      if (result.ok) {
        router.refresh();
      }
    });
  }

  function saveGoals() {
    setGoalStatus(null);
    startTransition(async () => {
      const result = await saveMyGoals({
        year: Number(year),
        staffGoal: toAmount(staffGoal),
        masterGoal: showMasterGoal ? toAmount(masterGoal) : null,
      });

      setGoalStatus({
        tone: result.ok ? "good" : "danger",
        message: result.message,
      });

      if (result.ok) {
        router.refresh();
      }
    });
  }

  function removeEverything() {
    if (
      !window.confirm(
        "Remove every figure and goal you have entered yourself, for all years? S1P's final figures stay. This cannot be undone.",
      )
    ) {
      return;
    }

    setRemoveStatus(null);
    startTransition(async () => {
      const result = await deleteAllMyNumbers();

      setRemoveStatus({
        tone: result.ok ? "good" : "danger",
        message: result.message,
      });

      if (result.ok) {
        setAmounts(Object.fromEntries(days.map((day) => [day.date, ""])));
        setTotal("");
        setStaffGoal("");
        setMasterGoal("");
        router.refresh();
      }
    });
  }

  return (
    <>
      <section className="rounded-lg border border-line bg-panel shadow-sm">
        <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-ink">Enter my numbers</h2>
            <p className="max-w-2xl text-sm text-muted">
              Optional. Track a month as it goes with a figure for each day, a
              single total from your scorecard, or both, and skip any day you
              like. These are your own running figures. They show what it
              takes to finish the month on target, and they never count toward
              your totals, comparisons or marks: only S1P&apos;s final figure
              does, once it is in.
            </p>
          </div>
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="my-numbers-month">
              Month
            </label>
            <select
              id="my-numbers-month"
              value={month}
              onChange={(event) =>
                router.push(
                  `/my-numbers?year=${year}&month=${event.target.value}`,
                )
              }
              className="h-10 rounded-lg border border-line bg-white px-3 text-sm font-semibold text-ink"
            >
              {monthOptions.map((option) => (
                <option key={option.month} value={option.month}>
                  {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={saveMonth}
              disabled={isPending}
              className="h-10 rounded-lg bg-ink px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3a332b] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isPending ? "Saving" : "Save month"}
            </button>
          </div>
        </div>

        <div className="grid gap-5 p-5 lg:grid-cols-[1fr_280px]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-sm">
              <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Day</th>
                  <th className="px-4 py-3 font-semibold">Attendance</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    My production
                  </th>
                </tr>
              </thead>
              <tbody>
                {days.map((day) => (
                  <tr key={day.date} className="border-t border-line">
                    <td className="px-4 py-2 font-medium text-ink">
                      <label htmlFor={`my-day-${day.date}`}>
                        {fullDate(day.date)}
                      </label>
                    </td>
                    <td className="px-4 py-2 text-muted">
                      {day.attendance ?? "-"}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <input
                        id={`my-day-${day.date}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={amounts[day.date] ?? ""}
                        onChange={(event) =>
                          setAmounts((current) => ({
                            ...current,
                            [day.date]: event.target.value,
                          }))
                        }
                        className={inputClass}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-4">
            <div className="rounded-lg border border-line bg-background p-4">
              <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
                Daily figures
              </p>
              <p className="mt-1 font-mono text-xl font-semibold text-ink">
                {money(dailySum)}
              </p>
              <p className="mt-1 text-sm text-muted">
                {daysEntered} {daysEntered === 1 ? "day" : "days"} entered
              </p>
            </div>
            <label className="block text-sm font-medium text-ink">
              Month total from my scorecard
              <input
                type="number"
                min="0"
                step="0.01"
                value={total}
                placeholder="Optional"
                onChange={(event) => setTotal(event.target.value)}
                className={`${inputClass} mt-2 w-full`}
              />
              <span className="mt-1 block text-xs font-normal text-muted">
                Leave blank to use the daily figures.
              </span>
            </label>
            {officialTotal !== undefined ? (
              <p className="rounded-lg border border-[#b6d8c4] bg-[#edf7f0] px-3 py-2 text-sm text-success">
                S1P&apos;s final figure for this month is{" "}
                <span className="font-mono font-semibold">
                  {money(officialTotal)}
                </span>
                . That is the figure the page uses; what is entered here no
                longer counts for this month.
              </p>
            ) : null}
            <StatusLine status={monthStatus} />
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-ink">My goals for {year}</h2>
        <p className="max-w-2xl text-sm text-muted">
          Your own annual production goal
          {showMasterGoal ? "s, on each budget's basis" : ""}. Progress is
          measured along the practice&apos;s monthly goals, so busy months
          carry more of it.
          {goalReference ? ` For reference, ${goalReference}.` : ""}
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium text-ink">
            {showMasterGoal ? "Staff budget basis" : "Annual goal"}
            <input
              type="number"
              min="0"
              step="0.01"
              value={staffGoal}
              placeholder="Not set"
              onChange={(event) => setStaffGoal(event.target.value)}
              className={`${inputClass} mt-1 block w-44`}
            />
          </label>
          {showMasterGoal ? (
            <label className="text-sm font-medium text-ink">
              Master budget basis
              <input
                type="number"
                min="0"
                step="0.01"
                value={masterGoal}
                placeholder="Not set"
                onChange={(event) => setMasterGoal(event.target.value)}
                className={`${inputClass} mt-1 block w-44`}
              />
            </label>
          ) : null}
          <button
            type="button"
            onClick={saveGoals}
            disabled={isPending}
            className="h-10 rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink shadow-sm transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-60"
          >
            Save goals
          </button>
        </div>
        <div className="mt-3">
          <StatusLine status={goalStatus} />
        </div>
      </section>

      <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-ink">Who can see this</h2>
        <div className="mt-1 max-w-3xl space-y-2 text-sm leading-6 text-muted">
          <p>
            <span className="font-semibold text-ink">
              What you enter yourself: only you.
            </span>{" "}
            Your daily figures, your own month totals and your goals are
            stored against your own login. No admin, office manager or other
            doctor can open them in the tracker, and they never appear in
            exports, the change log or notifications.
          </p>
          <p>
            <span className="font-semibold text-ink">
              S1P&apos;s final monthly figures: you and the practice admin.
            </span>{" "}
            They come from S1P&apos;s doctor production report, and the admin
            enters them for every doctor. No other doctor, office manager or
            staff member can see yours. The average doctor figure is a mean
            across at least three doctors, so it never shows any one
            doctor&apos;s number.
          </p>
          <p>
            One limit you should know about: whoever administers the
            practice&apos;s database account could read the stored figures
            directly, outside the tracker.
          </p>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={removeEverything}
            disabled={isPending}
            className="h-10 rounded-lg border border-[#f3bbb5] bg-panel px-4 text-sm font-semibold text-danger transition hover:bg-[#fff0ee] disabled:cursor-not-allowed disabled:opacity-60"
          >
            Remove what I have entered
          </button>
          <StatusLine status={removeStatus} />
        </div>
      </section>
    </>
  );
}
